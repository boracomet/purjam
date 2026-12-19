package main

import (
	"io"
	"net/http"
	"os"
	"path/filepath"

	"github.com/gin-gonic/gin"
)

// Image upload for image cards. Files go to data/uploads under a random name;
// only PNG, JPEG, GIF and WebP are kept, sniffed from the bytes, not the name.
// A locked canvas needs its access token to upload.

const maxUpload = 15 << 20

var imageExt = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp"}

func uploadsDir() string { return filepath.Join(dataDir, "uploads") }

func uploadImage(c *gin.Context) {
	mu.Lock()
	cv := findCanvas(c.Param("id"))
	ok := cv != nil && canEnter(cv, c.Query("token"))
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
	if err := os.MkdirAll(uploadsDir(), 0o755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Kaydedilemedi"})
		return
	}
	name := randomID() + ext
	out, err := os.Create(filepath.Join(uploadsDir(), name))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Kaydedilemedi"})
		return
	}
	defer out.Close()
	if _, err := out.Write(head[:n]); err == nil {
		_, err = io.Copy(out, f)
	}
	if err != nil {
		os.Remove(out.Name())
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Kaydedilemedi"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"url": "/uploads/" + name})
}
