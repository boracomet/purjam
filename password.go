package main

import (
	"strings"
	"unicode"
)

// weakPassword returns why a new password is not good enough, or "".
// The rule: 10–72 characters (bcrypt reads 72 bytes), and either three kinds
// of character (lower case, upper case, digits, symbols) or a long passphrase
// of 16 or more. Common passwords and ones built from the name or e-mail are
// refused.
func weakPassword(pw, name, email string) string {
	if len(pw) > 72 {
		return "Şifre en fazla 72 karakter olabilir"
	}
	if len([]rune(pw)) < 10 {
		return "Şifre en az 10 karakter olmalı"
	}
	var lower, upper, digit, other bool
	for _, r := range pw {
		switch {
		case unicode.IsLower(r):
			lower = true
		case unicode.IsUpper(r):
			upper = true
		case unicode.IsDigit(r):
			digit = true
		default:
			other = true
		}
	}
	kinds := 0
	for _, k := range []bool{lower, upper, digit, other} {
		if k {
			kinds++
		}
	}
	if kinds < 3 && len([]rune(pw)) < 16 {
		return "Şifrede büyük harf, küçük harf, rakam ve sembolden en az üçü olmalı (ya da 16+ karakterlik bir cümle kullan)"
	}
	low := strings.ToLower(pw)
	distinct := map[rune]bool{}
	for _, r := range low {
		distinct[r] = true
	}
	if len(distinct) < 5 {
		return "Şifre çok tekrarlı: daha çeşitli karakterler kullan"
	}
	for _, w := range commonPasswords {
		if strings.Contains(low, w) && len(low)-len(w) < 6 {
			return "Bu şifre çok yaygın, tahmin edilmesi kolay"
		}
	}
	for _, part := range []string{strings.ToLower(strings.TrimSpace(name)), strings.ToLower(strings.ReplaceAll(name, " ", "")), strings.ToLower(strings.SplitN(email, "@", 2)[0])} {
		if len([]rune(part)) >= 3 && strings.Contains(low, part) {
			return "Şifre adını ya da e-posta adresini içermemeli"
		}
	}
	return ""
}

var commonPasswords = []string{
	"password", "parola", "sifre", "şifre", "qwerty", "asdfgh", "zxcvbn", "123456", "654321", "111111",
	"000000", "abc123", "iloveyou", "letmein", "welcome", "admin", "monkey", "dragon", "football",
	"baseball", "sunshine", "princess", "master", "shadow", "superman", "batman", "trustno1",
	"purjam", "galatasaray", "fenerbahce", "besiktas", "trabzonspor", "istanbul", "ankara", "türkiye", "turkiye",
	"qwertyuiop", "1q2w3e", "q1w2e3", "passw0rd", "p@ssw0rd", "changeme",
}
