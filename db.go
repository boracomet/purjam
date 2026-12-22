package main

import (
	"database/sql"
	"errors"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
	_ "modernc.org/sqlite"
)

// The database. By default PurJam keeps everything in one SQLite file
// (data/purjam.db), which needs no setup. With DATABASE_URL set to a
// postgres:// address it uses Postgres instead, for running several servers
// or keeping data off the machine.
//
// The data is stored as a few JSON documents in one key/value table: the
// canvases with their components, the accounts, the published pages and the
// GIF library. On the first start with a database, the JSON files of older
// versions (canvases.json, accounts.json, ...) are read once and copied in;
// the files themselves are left where they are.

var (
	db     *sql.DB
	dbKind string // "sqlite" or "postgres"
)

func openDB() {
	url := os.Getenv("DATABASE_URL")
	var err error
	if strings.HasPrefix(url, "postgres://") || strings.HasPrefix(url, "postgresql://") {
		dbKind = "postgres"
		db, err = sql.Open("pgx", url)
	} else {
		dbKind = "sqlite"
		path := filepath.Join(dataDir, "purjam.db")
		if strings.HasPrefix(url, "sqlite:") {
			path = strings.TrimPrefix(strings.TrimPrefix(url, "sqlite:"), "//")
		}
		db, err = sql.Open("sqlite", "file:"+path+"?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)")
		if err == nil {
			db.SetMaxOpenConns(1)
		}
	}
	if err == nil {
		err = db.Ping()
	}
	if err == nil {
		_, err = db.Exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, t BIGINT NOT NULL)`)
	}
	if err != nil {
		log.Fatalf("veritabanı açılamadı (%s): %v", dbKind, err)
	}
	log.Printf("veritabanı: %s", dbKind)
}

func dbRead(k string) ([]byte, bool, error) {
	var v string
	err := db.QueryRow(`SELECT v FROM kv WHERE k = $1`, k).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	return []byte(v), err == nil, err
}

// dbAll reads every document.
func dbAll() ([][]byte, error) {
	if db == nil { // tests
		return nil, nil
	}
	rows, err := db.Query(`SELECT v FROM kv`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := [][]byte{}
	for rows.Next() {
		var v []byte
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// dbPrefix reads the documents whose key begins with p.
func dbPrefix(p string) (map[string][]byte, error) {
	out := map[string][]byte{}
	if db == nil { // tests
		return out, nil
	}
	rows, err := db.Query(`SELECT k, v FROM kv WHERE k LIKE $1`, p+"%")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var k string
		var v []byte
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		out[k] = v
	}
	return out, rows.Err()
}

func dbDrop(k string) {
	if db == nil {
		return
	}
	if _, err := db.Exec(`DELETE FROM kv WHERE k = $1`, k); err != nil {
		log.Printf("silinemedi (%s): %v", k, err)
	}
}

func dbGet(k string) ([]byte, bool) {
	v, ok, err := dbRead(k)
	if err != nil {
		log.Printf("okunamadı (%s): %v", k, err)
	}
	return v, ok
}

func dbPut(k string, v []byte) error {
	if db == nil { // tests, or a save timer firing before the database opened
		return nil
	}
	_, err := db.Exec(`INSERT INTO kv (k, v, t) VALUES ($1, $2, $3) ON CONFLICT (k) DO UPDATE SET v = excluded.v, t = excluded.t`, k, string(v), time.Now().UnixMilli())
	if err != nil {
		log.Printf("kaydedilemedi (%s): %v", k, err)
	}
	return err
}

// readStore reads a document from the database, or the first time from the
// JSON file an older version wrote, copying it into the database.
func readStore(key, legacyFile string) ([]byte, bool) {
	v, ok, err := dbRead(key)
	if err != nil { // not "empty": starting without the data would save over it
		log.Fatalf("veritabanından okunamadı (%s): %v", key, err)
	}
	if ok {
		return v, true
	}
	raw, err := os.ReadFile(filepath.Join(dataDir, legacyFile))
	if err != nil {
		return nil, false
	}
	if dbPut(key, raw) == nil {
		log.Printf("%s veritabanına taşındı", legacyFile)
	}
	return raw, true
}
