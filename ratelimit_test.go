package main

import (
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestLimiterBurstAndRefill(t *testing.T) {
	l := &limiter{rate: 10, burst: 3, m: map[string]*bucket{}}
	for i := 0; i < 3; i++ {
		if ok, _ := l.allow("k"); !ok {
			t.Fatal("burst refused")
		}
	}
	if ok, wait := l.allow("k"); ok || wait <= 0 {
		t.Fatal("over burst allowed")
	}
	if ok, _ := l.allow("other"); !ok {
		t.Fatal("keys are not separate")
	}
	time.Sleep(120 * time.Millisecond)
	if ok, _ := l.allow("k"); !ok {
		t.Fatal("no refill")
	}
}

func TestClientIP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ip := func(remote string, h map[string]string) string {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("GET", "/", nil)
		c.Request.RemoteAddr = remote
		for k, v := range h {
			c.Request.Header.Set(k, v)
		}
		return clientIP(c)
	}
	if got := ip("203.0.113.9:5000", map[string]string{"X-Forwarded-For": "1.2.3.4", "CF-Connecting-IP": "1.2.3.4"}); got != "203.0.113.9" {
		t.Errorf("direct peer spoofed headers: %s", got)
	}
	if got := ip("127.0.0.1:5000", map[string]string{"X-Forwarded-For": "6.6.6.6, 203.0.113.9"}); got != "203.0.113.9" {
		t.Errorf("proxy: %s", got)
	}
	if got := ip("127.0.0.1:5000", map[string]string{"X-Forwarded-For": "162.158.1.1", "CF-Connecting-IP": "198.51.100.7"}); got != "198.51.100.7" {
		t.Errorf("cloudflare: %s", got)
	}
	if got := ip("127.0.0.1:5000", map[string]string{"X-Forwarded-For": "203.0.113.9", "CF-Connecting-IP": "198.51.100.7"}); got != "203.0.113.9" {
		t.Errorf("fake CF header believed: %s", got)
	}
	if got := ip("[2001:db8:1:2:3:4:5:6]:5000", nil); got != "2001:db8:1:2::/64" {
		t.Errorf("ipv6: %s", got)
	}
}
