package main

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Rate limits against abuse: token buckets kept in memory, keyed by the
// client's real IP (or by account where that is the target, as for failed
// logins). Each bucket refills at a steady rate up to its burst, so normal
// use never meets a limit while scripts and floods do.

type bucket struct {
	tokens float64
	last   time.Time
}

type limiter struct {
	name  string
	rate  float64 // tokens per second
	burst float64
	mu    sync.Mutex
	m     map[string]*bucket
}

var limiters []*limiter

// newLimiter allows n events per period, with up to burst at once.
func newLimiter(name string, n int, per time.Duration, burst int) *limiter {
	l := &limiter{name: name, rate: float64(n) / per.Seconds(), burst: float64(burst), m: map[string]*bucket{}}
	limiters = append(limiters, l)
	return l
}

func (l *limiter) fill(key string, now time.Time) *bucket {
	b := l.m[key]
	if b == nil {
		b = &bucket{tokens: l.burst, last: now}
		l.m[key] = b
	}
	b.tokens = min(l.burst, b.tokens+now.Sub(b.last).Seconds()*l.rate)
	b.last = now
	return b
}

// allow takes one token; when there is none it says how long until there is.
func (l *limiter) allow(key string) (bool, time.Duration) { return l.allowN(key, 1) }

// allowN takes n tokens at once (bytes, for limitBytes).
func (l *limiter) allowN(key string, n float64) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	b := l.fill(key, time.Now())
	if b.tokens >= n {
		b.tokens -= n
		return true, 0
	}
	return false, time.Duration((n - b.tokens) / l.rate * float64(time.Second))
}

// blocked says whether the bucket is empty, without taking a token.
func (l *limiter) blocked(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	b := l.fill(key, time.Now())
	if b.tokens >= 1 {
		return false, 0
	}
	return true, time.Duration((1 - b.tokens) / l.rate * float64(time.Second))
}

// forget refills a key's bucket.
func (l *limiter) forget(key string) {
	l.mu.Lock()
	delete(l.m, key)
	l.mu.Unlock()
}

// sweep drops buckets that have refilled: they hold nothing worth keeping.
func (l *limiter) sweep() {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	for k, b := range l.m {
		if b.tokens+now.Sub(b.last).Seconds()*l.rate >= l.burst {
			delete(l.m, k)
		}
	}
}

func init() {
	go func() {
		for range time.Tick(time.Minute) {
			for _, l := range limiters {
				l.sweep()
			}
		}
	}()
}

var (
	limitAPI     = newLimiter("api", 600, time.Minute, 300)        // every page and API call
	limitAuth    = newLimiter("auth", 10, time.Minute, 10)         // sign in, sign up, passwords, invites accepted
	limitLoginID = newLimiter("login", 8, 15*time.Minute, 8)       // failed logins per account name
	limitLoginPC = newLimiter("logindev", 8, 15*time.Minute, 8)    // the same, from a browser that signed in to it before
	limitPhotos  = newLimiter("photos", 30, time.Minute, 20)       // photo searches passed on to Unsplash or Openverse
	limitMail    = newLimiter("mail", 20, time.Hour, 10)           // anything that sends e-mail
	limitNote    = newLimiter("note", 60, time.Minute, 60)         // quick notes, also many at once after a time offline
	limitCreate  = newLimiter("create", 20, time.Hour, 10)         // trial canvases, published pages
	limitUpload  = newLimiter("upload", 60, 10*time.Minute, 30)    // images and files
	limitSocket  = newLimiter("socket", 30, time.Minute, 30)       // websocket connects
	limitReset   = newLimiter("reset", 3, time.Hour, 3)            // password reset mails per address
	limitPubPass = newLimiter("pubpass", 10, 15*time.Minute, 10)   // wrong passwords per published page and IP
	limitHistory = newLimiter("history", 20, time.Minute, 10)      // reading the backups
	limitBytes   = newLimiter("bytes", 2<<30, 24*time.Hour, 1<<30) // uploaded bytes per IP
	limitCanvas  = newLimiter("canvas", 30, time.Hour, 15)         // new canvases per account
)

const maxSocketsPerIP = 40

var (
	socketsMu sync.Mutex
	sockets   = map[string]int{}
)

// socketOpen counts a websocket per IP; the returned func closes it.
func socketOpen(ip string) (func(), bool) {
	socketsMu.Lock()
	defer socketsMu.Unlock()
	if sockets[ip] >= maxSocketsPerIP {
		return nil, false
	}
	sockets[ip]++
	return func() {
		socketsMu.Lock()
		if sockets[ip]--; sockets[ip] <= 0 {
			delete(sockets, ip)
		}
		socketsMu.Unlock()
	}, true
}

func tooMany(c *gin.Context, wait time.Duration) {
	c.Header("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
	c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "Çok fazla istek: biraz bekleyip yeniden dene"})
}

// limit is a middleware that spends one token of l per request.
func limit(l *limiter) gin.HandlerFunc {
	return func(c *gin.Context) {
		if ok, wait := l.allow(clientIP(c)); !ok {
			tooMany(c, wait)
			return
		}
		c.Next()
	}
}

// limitAll is the general limit; static files are cheap and not counted.
func limitAll(c *gin.Context) {
	if strings.HasPrefix(c.Request.URL.Path, "/static/") || c.Request.URL.Path == "/mcp" { // /mcp counts per connection: one address may be a whole AI service
		c.Next()
		return
	}
	limit(limitAPI)(c)
}

// clientIP is the address of the person, not of a proxy. The app sits behind
// a local reverse proxy (Traefik), which puts the address it sees last in
// X-Forwarded-For; when that address is Cloudflare's, Cloudflare's
// CF-Connecting-IP names the visitor. Headers are believed only from those
// hops, so nobody can pick their own address by sending them.
func clientIP(c *gin.Context) string {
	ip := lastHop(c)
	if ip == nil {
		return c.Request.RemoteAddr
	}
	if fromCloudflare(ip) {
		if p := net.ParseIP(strings.TrimSpace(c.GetHeader("CF-Connecting-IP"))); p != nil {
			ip = p
		}
	}
	if ip.To4() == nil { // an IPv6 user usually holds a whole /64
		return ip.Mask(net.CIDRMask(64, 128)).String() + "/64"
	}
	return ip.String()
}

// lastHop is the address the request came from as far as our own proxy tells.
func lastHop(c *gin.Context) net.IP {
	ip := hostIP(c.Request.RemoteAddr)
	if ip == nil {
		return nil
	}
	if ip.IsLoopback() || ip.IsPrivate() {
		if xff := c.GetHeader("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			if p := net.ParseIP(strings.TrimSpace(parts[len(parts)-1])); p != nil {
				ip = p
			}
		} else if p := net.ParseIP(strings.TrimSpace(c.GetHeader("X-Real-Ip"))); p != nil {
			ip = p
		}
	}
	return ip
}

func hostIP(addr string) net.IP {
	if h, _, err := net.SplitHostPort(addr); err == nil {
		addr = h
	}
	return net.ParseIP(addr)
}

// Cloudflare's published ranges: https://www.cloudflare.com/ips/
var cloudflareNets = func() []*net.IPNet {
	var out []*net.IPNet
	for _, s := range []string{
		"173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
		"108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
		"162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
		"2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32",
		"2a06:98c0::/29", "2c0f:f248::/32",
	} {
		_, n, _ := net.ParseCIDR(s)
		out = append(out, n)
	}
	return out
}()

func fromCloudflare(ip net.IP) bool {
	for _, n := range cloudflareNets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}
