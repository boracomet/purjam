package main

import (
	"io"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

// Image upload for image cards. Files go to uploads/ (disk or bucket, blob.go) under a random name;
// only PNG, JPEG, GIF and WebP are kept, sniffed from the bytes, not the name.
// A locked canvas needs its access token to upload.

const maxUpload = 15 << 20

var imageExt = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp"}

func uploadImage(c *gin.Context) {
	uid := userID(c)
	mu.Lock()
	cv := findCanvas(c.Param("id"))
	ok := cv != nil && allowed(cv, c.Query("token"), uid, "files")
	owner := ""
	if ok {
		owner = cv.Owner
	}
	mu.Unlock()
	if !ok {
		c.JSON(http.StatusForbidden, gin.H{"error": "Bu canvasa yükleme izni yok"})
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxUpload+4096)
	fh, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dosya çok büyük ya da okunamadı (en çok 15 MB)"})
		return
	}
	f, err := fh.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dosya okunamadı"})
		return
	}
	defer f.Close()
	head := make([]byte, 512)
	n, _ := io.ReadFull(f, head)
	ext, good := imageExt[http.DetectContentType(head[:n])]
	if !good {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Yalnızca PNG, JPEG, GIF ya da WebP resim"})
		return
	}
	rest, err := io.ReadAll(io.LimitReader(f, maxUpload))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dosya okunamadı"})
		return
	}
	if ok, wait := limitBytes.allowN(clientIP(c), float64(n+len(rest))); !ok {
		tooMany(c, wait)
		return
	}
	if !roomFor(owner, int64(n+len(rest))) {
		storageFull(c)
		return
	}
	name := randomID() + ext
	if err := blobs.Put("uploads/"+name, append(head[:n:n], rest...), http.DetectContentType(head[:n])); err != nil {
		log.Printf("resim kaydedilemedi: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Kaydedilemedi"})
		return
	}
	rememberBlob("uploads/" + name)
	statCount(uid, "file", 1)
	statCount(uid, "bytes", int64(n+len(rest)))
	c.JSON(http.StatusOK, gin.H{"url": "/uploads/" + name})
}
