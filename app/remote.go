package main

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/leeguooooo/shikigami/app/pair"
)

// recordMax is how large the record gets before a new one begins. The one before it is kept.
const recordMax = 512 << 10

// record keeps what other Macs changed on this one: which one, when and the name
// of the step. Nothing that was written or chosen is in it.
type record struct {
	mu   sync.Mutex
	path string
}

func (r *record) add(p pair.Phone, what string) {
	b, err := json.Marshal(struct {
		At   time.Time `json:"at"`
		Mac  string    `json:"mac"`
		Key  string    `json:"key"`
		What string    `json:"what"`
	}{time.Now(), p.Name, p.Key, what})
	if err != nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.write(append(b, '\n')); err != nil {
		log.Println("record of other macs:", err)
	}
}

func (r *record) write(line []byte) error {
	if err := os.MkdirAll(filepath.Dir(r.path), 0o700); err != nil {
		return err
	}
	if x, err := os.Stat(r.path); err == nil && x.Size() > recordMax {
		if err := os.Rename(r.path, r.path+".old"); err != nil {
			return err
		}
	}
	f, err := os.OpenFile(r.path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(line)
	if e := f.Close(); err == nil {
		err = e
	}
	return err
}
