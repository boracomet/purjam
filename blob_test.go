package main

import (
	"net/url"
	"strings"
	"testing"
)

// Test vectors from the AWS Signature Version 4 examples for Amazon S3
// (header-based authentication, the example keys AWS publishes).
func TestS3Authorization(t *testing.T) {
	const key, secret = "AKIAIOSFODNN7EXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
	empty := sha256Hex(nil)
	cases := []struct{ rawURL, want string }{
		{"https://examplebucket.s3.amazonaws.com/?lifecycle=", "fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543"},
		{"https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J", "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7"},
	}
	for _, c := range cases {
		u, _ := url.Parse(c.rawURL)
		got := s3Authorization("GET", u, empty, "20130524T000000Z", "us-east-1", key, secret)
		if !strings.HasSuffix(got, "Signature="+c.want) {
			t.Errorf("%s:\n got %s\nwant …Signature=%s", c.rawURL, got, c.want)
		}
	}
}
