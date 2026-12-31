package pair

import (
	"bufio"
	"io"
	"net"
	"sync"
	"time"

	"github.com/klauspost/compress/zstd"
)

// Between Macs everything the service says goes through one zstd stream. It
// says its whole state again with every change, and against what went before
// that is next to nothing. The window has to hold the state before.
const packWindow = 8 << 20

// out writes lines to a device, one at a time. A slow connection may take as
// long as it needs, as long as it moves.
type out struct {
	mu sync.Mutex
	c  net.Conn
	z  *zstd.Encoder
}

func newOut(c net.Conn, pack bool) (*out, error) {
	o := &out{c: c}
	if pack {
		z, err := zstd.NewWriter(moving{c}, zstd.WithWindowSize(packWindow), zstd.WithEncoderConcurrency(1), zstd.WithEncoderLevel(zstd.SpeedDefault))
		if err != nil {
			return nil, err
		}
		o.z = z
	}
	return o, nil
}

func (o *out) line(b []byte) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	b = append(b[:len(b):len(b)], '\n')
	if o.z == nil {
		_, err := moving{o.c}.Write(b)
		return err
	}
	if _, err := o.z.Write(b); err != nil {
		return err
	}
	return o.z.Flush()
}

// moving gives each part of a long write a time of its own.
type moving struct{ c net.Conn }

func (m moving) Write(p []byte) (n int, err error) {
	const part = 16 << 10
	for len(p) > 0 && err == nil {
		k := 0
		_ = m.c.SetWriteDeadline(time.Now().Add(patience))
		k, err = m.c.Write(p[:min(part, len(p))])
		n, p = n+k, p[k:]
	}
	return n, err
}

// patient is the reading side of that, once on is set: before, whoever reads
// sets the time.
type patient struct {
	net.Conn
	on bool
	// rest is what comes after a line that was read by itself.
	rest *bufio.Reader
}

func (p *patient) Read(b []byte) (int, error) {
	if p.on {
		_ = p.SetReadDeadline(time.Now().Add(patience))
	}
	return p.Conn.Read(b)
}

// byLine never reads past the end of a line that a Scanner is after, so that
// what follows can be read in another way.
type byLine struct {
	in   *bufio.Reader
	left []byte
}

func (l *byLine) Read(p []byte) (int, error) {
	if len(l.left) == 0 {
		b, err := l.in.ReadSlice('\n')
		if len(b) == 0 && err != nil {
			return 0, err
		}
		l.left = b
	}
	n := copy(p, l.left)
	l.left = l.left[n:]
	return n, nil
}

func scan(in io.Reader) *bufio.Scanner {
	x := bufio.NewScanner(in)
	x.Buffer(nil, 16<<20)
	return x
}

func unpack(in io.Reader) (*bufio.Scanner, error) {
	z, err := zstd.NewReader(in, zstd.WithDecoderConcurrency(1), zstd.WithDecoderMaxWindow(2*packWindow))
	if err != nil {
		return nil, err
	}
	return scan(z), nil
}
