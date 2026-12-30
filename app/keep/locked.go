package keep

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"time"
)

// Key is where the key of a locked file is.
type Key interface {
	Load() ([]byte, error)
	Save([]byte) error
}

func cipherOf(k Key, anew bool) (cipher.AEAD, error) {
	key, err := k.Load()
	if err == nil && len(key) != 32 {
		if !anew {
			return nil, errors.New("no key")
		}
		key = random(32)
		err = k.Save(key)
	}
	if err != nil {
		return nil, err
	}
	b, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(b)
}

func random(n int) []byte {
	b := make([]byte, n)
	_, _ = rand.Read(b) // never fails
	return b
}

// unlock reads a locked file; nil if there is none that can be read.
func unlock(path string, k Key) []byte {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	c, err := cipherOf(k, false)
	if err != nil || len(b) < c.NonceSize() {
		return nil
	}
	b, _ = c.Open(nil, b[:c.NonceSize()], b[c.NonceSize():], nil)
	return b
}

func lock(path string, k Key, b []byte) {
	c, err := cipherOf(k, true)
	if err != nil {
		return
	}
	nonce := random(c.NonceSize())
	if os.MkdirAll(filepath.Dir(path), 0o700) != nil {
		return
	}
	next := path + "." + time.Now().Format("150405.000000")
	if os.WriteFile(next, c.Seal(nonce, nonce, b, nil), 0o600) != nil || os.Rename(next, path) != nil {
		_ = os.Remove(next)
	}
}
