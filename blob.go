package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// File storage for uploaded images ("uploads/…") and file cards ("files/…").
// With an S3-compatible bucket configured (Cloudflare R2, AWS S3, MinIO,
// Backblaze B2, …) files go there; otherwise they are written to the data
// folder on disk. Files are always served through PurJam, so canvas
// passwords and published-page keys still decide who may read them, and the
// bucket can stay private.
//
//	S3_BUCKET             bucket name (turns the bucket on)
//	S3_ENDPOINT           e.g. https://<account>.r2.cloudflarestorage.com
//	                      (empty: AWS, https://s3.<region>.amazonaws.com)
//	S3_REGION             "auto" for R2 (the default), e.g. eu-central-1 for AWS
//	S3_ACCESS_KEY_ID      access key
//	S3_SECRET_ACCESS_KEY  secret key

type blobInfo struct {
	Name string // without the folder
	Size int64
	Time int64 // ms
}

type blobStore interface {
	Kind() string
	Put(key string, data []byte, ctype string) error
	Get(key string) (io.ReadCloser, int64, time.Time, error)
	Exists(key string) bool
	Delete(key string) error
	List(folder string) []blobInfo
	Usage() (bytes int64, files int)
}

var (
	blobs     blobStore
	knownMu   sync.Mutex
	knownBlob = map[string]bool{} // keys stored since start, so card checks need no round trip
)

func openBlobs() {
	bucket := os.Getenv("S3_BUCKET")
	if bucket == "" {
		blobs = diskBlobs{}
		log.Printf("dosyalar: disk (%s)", dataDir)
		return
	}
	region := env("S3_REGION", "auto")
	endpoint := strings.TrimRight(os.Getenv("S3_ENDPOINT"), "/")
	if endpoint == "" {
		r := region
		if r == "auto" {
			r = "us-east-1"
		}
		endpoint = "https://s3." + r + ".amazonaws.com"
	}
	s := &s3Blobs{bucket: bucket, endpoint: endpoint, region: region,
		key: env("S3_ACCESS_KEY_ID", os.Getenv("AWS_ACCESS_KEY_ID")), secret: env("S3_SECRET_ACCESS_KEY", os.Getenv("AWS_SECRET_ACCESS_KEY"))}
	if s.key == "" || s.secret == "" {
		log.Fatal("S3_BUCKET ayarlı ama S3_ACCESS_KEY_ID ya da S3_SECRET_ACCESS_KEY yok")
	}
	blobs = s
	if res, err := s.do("GET", "", url.Values{"list-type": {"2"}, "max-keys": {"1"}}, nil, ""); err != nil {
		log.Printf("uyarı: bucket'a ulaşılamadı: %v", err)
	} else {
		res.Body.Close()
		if res.StatusCode != 200 {
			log.Printf("uyarı: bucket yanıtı %s; anahtarları ve bucket adını kontrol et", res.Status)
		}
	}
	log.Printf("dosyalar: %s (%s)", s.Kind(), bucket)
}

func rememberBlob(key string) {
	knownMu.Lock()
	knownBlob[key] = true
	knownMu.Unlock()
}

func forgetBlob(key string) {
	knownMu.Lock()
	delete(knownBlob, key)
	knownMu.Unlock()
}

func blobExists(key string) bool {
	knownMu.Lock()
	ok := knownBlob[key]
	knownMu.Unlock()
	return ok || blobs.Exists(key)
}

/* ---------- disk ---------- */

type diskBlobs struct{}

func (diskBlobs) Kind() string { return "disk" }

func (diskBlobs) path(key string) string { return filepath.Join(dataDir, filepath.FromSlash(key)) }

func (d diskBlobs) Put(key string, data []byte, _ string) error {
	p := d.path(key)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(p+".tmp", data, 0o644); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

func (d diskBlobs) Get(key string) (io.ReadCloser, int64, time.Time, error) {
	f, err := os.Open(d.path(key))
	if err != nil {
		return nil, 0, time.Time{}, err
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, 0, time.Time{}, err
	}
	return f, st.Size(), st.ModTime(), nil
}

func (d diskBlobs) Exists(key string) bool {
	_, err := os.Stat(d.path(key))
	return err == nil
}

func (d diskBlobs) Delete(key string) error { return os.Remove(d.path(key)) }

func (d diskBlobs) List(folder string) []blobInfo {
	entries, _ := os.ReadDir(filepath.Join(dataDir, folder))
	out := []blobInfo{}
	for _, e := range entries {
		if st, err := e.Info(); err == nil && !e.IsDir() && !strings.HasSuffix(e.Name(), ".tmp") {
			out = append(out, blobInfo{e.Name(), st.Size(), st.ModTime().UnixMilli()})
		}
	}
	return out
}

func (d diskBlobs) Usage() (int64, int) { return usageOf(d) }

func usageOf(b blobStore) (int64, int) {
	var n int64
	files := 0
	for _, f := range []string{"uploads", "files", "support"} {
		for _, x := range b.List(f) {
			n += x.Size
			files++
		}
	}
	return n, files
}

/* ---------- S3 / R2 ---------- */

type s3Blobs struct {
	bucket, endpoint, region, key, secret string
	usageMu                               sync.Mutex
	usageAt                               time.Time
	usageN                                int64
	usageF                                int
}

func (s *s3Blobs) Kind() string {
	if strings.Contains(s.endpoint, "r2.cloudflarestorage.com") {
		return "r2"
	}
	return "s3"
}

var s3Client = &http.Client{Timeout: 60 * time.Second}

func hmacSHA(key []byte, s string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(s))
	return h.Sum(nil)
}

func sha256Hex(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// do sends one request signed with AWS Signature Version 4 (path-style URL).
func (s *s3Blobs) do(method, key string, q url.Values, body []byte, ctype string) (*http.Response, error) {
	req, err := s.request(method, key, q, body, ctype)
	if err != nil {
		return nil, err
	}
	return s3Client.Do(req)
}

var byteRange = regexp.MustCompile(`^bytes=\d*-\d*$`)

// serveRange passes one part of a file on, as a video player asks for it
// (Safari plays nothing without). False means nothing was sent.
func (s *s3Blobs) serveRange(c *gin.Context, key, ctype, cache string) bool {
	req, err := s.request("GET", key, nil, nil, "")
	if err != nil {
		return false
	}
	req.Header.Set("Range", c.GetHeader("Range"))
	res, err := s3Client.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusPartialContent {
		return false
	}
	c.DataFromReader(res.StatusCode, res.ContentLength, ctype, res.Body, map[string]string{"Content-Range": res.Header.Get("Content-Range"),
		"Accept-Ranges": "bytes", "Cache-Control": cache, "X-Content-Type-Options": "nosniff"})
	return true
}

func (s *s3Blobs) request(method, key string, q url.Values, body []byte, ctype string) (*http.Request, error) {
	u, err := url.Parse(s.endpoint + "/" + s.bucket + "/" + key)
	if err != nil {
		return nil, err
	}
	// Canonical query: keys sorted, values encoded with %20 for spaces.
	keys := make([]string, 0, len(q))
	for k := range q {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := []string{}
	for _, k := range keys {
		for _, v := range q[k] {
			parts = append(parts, awsEscape(k)+"="+awsEscape(v))
		}
	}
	u.RawQuery = strings.Join(parts, "&")

	amzDate := time.Now().UTC().Format("20060102T150405Z")
	payload := sha256Hex(body)
	auth := s3Authorization(method, u, payload, amzDate, s.region, s.key, s.secret)

	req, err := http.NewRequest(method, u.String(), bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("x-amz-content-sha256", payload)
	req.Header.Set("Authorization", auth)
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	return req, nil
}

// s3Authorization is the Signature Version 4 header for a request that signs
// host, x-amz-content-sha256 and x-amz-date. u.RawQuery must already be in
// canonical form (sorted, encoded).
func s3Authorization(method string, u *url.URL, payload, amzDate, region, key, secret string) string {
	day := amzDate[:8]
	canonical := strings.Join([]string{method, u.EscapedPath(), u.RawQuery,
		"host:" + u.Host, "x-amz-content-sha256:" + payload, "x-amz-date:" + amzDate, "",
		"host;x-amz-content-sha256;x-amz-date", payload}, "\n")
	scope := day + "/" + region + "/s3/aws4_request"
	toSign := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + sha256Hex([]byte(canonical))
	k := hmacSHA([]byte("AWS4"+secret), day)
	k = hmacSHA(k, region)
	k = hmacSHA(k, "s3")
	k = hmacSHA(k, "aws4_request")
	sig := hex.EncodeToString(hmacSHA(k, toSign))
	return fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=%s", key, scope, sig)
}

func awsEscape(s string) string {
	return strings.ReplaceAll(url.QueryEscape(s), "+", "%20")
}

func (s *s3Blobs) Put(key string, data []byte, ctype string) error {
	res, err := s.do("PUT", key, nil, data, ctype)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 300))
		return fmt.Errorf("bucket: %s %s", res.Status, msg)
	}
	s.usageMu.Lock()
	s.usageAt = time.Time{}
	s.usageMu.Unlock()
	return nil
}

func (s *s3Blobs) Get(key string) (io.ReadCloser, int64, time.Time, error) {
	res, err := s.do("GET", key, nil, nil, "")
	if err != nil {
		return nil, 0, time.Time{}, err
	}
	if res.StatusCode != 200 {
		res.Body.Close()
		return nil, 0, time.Time{}, errors.New(res.Status)
	}
	t, _ := http.ParseTime(res.Header.Get("Last-Modified"))
	return res.Body, res.ContentLength, t, nil
}

func (s *s3Blobs) Exists(key string) bool {
	res, err := s.do("HEAD", key, nil, nil, "")
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.StatusCode == 200
}

func (s *s3Blobs) Delete(key string) error {
	res, err := s.do("DELETE", key, nil, nil, "")
	if err != nil {
		return err
	}
	res.Body.Close()
	if res.StatusCode != 200 && res.StatusCode != 204 {
		return errors.New(res.Status)
	}
	s.usageMu.Lock()
	s.usageAt = time.Time{}
	s.usageMu.Unlock()
	return nil
}

func (s *s3Blobs) List(folder string) []blobInfo {
	out := []blobInfo{}
	token := ""
	for page := 0; page < 50; page++ {
		q := url.Values{"list-type": {"2"}, "prefix": {folder + "/"}}
		if token != "" {
			q.Set("continuation-token", token)
		}
		res, err := s.do("GET", "", q, nil, "")
		if err != nil {
			return out
		}
		var r struct {
			Contents []struct {
				Key          string
				Size         int64
				LastModified time.Time
			}
			IsTruncated           bool
			NextContinuationToken string
		}
		err = xml.NewDecoder(res.Body).Decode(&r)
		res.Body.Close()
		if err != nil || res.StatusCode != 200 {
			return out
		}
		for _, c := range r.Contents {
			out = append(out, blobInfo{strings.TrimPrefix(c.Key, folder+"/"), c.Size, c.LastModified.UnixMilli()})
		}
		if !r.IsTruncated {
			break
		}
		token = r.NextContinuationToken
	}
	return out
}

// Usage lists the bucket at most once a minute.
func (s *s3Blobs) Usage() (int64, int) {
	s.usageMu.Lock()
	defer s.usageMu.Unlock()
	if time.Since(s.usageAt) > time.Minute {
		s.usageN, s.usageF = usageOf(s)
		s.usageAt = time.Now()
	}
	return s.usageN, s.usageF
}
