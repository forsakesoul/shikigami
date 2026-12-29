package desk

import (
	"strconv"
	"strings"
)

// Older compares versions such as 0.54.0. What is not one is not older.
func Older(v, than string) bool {
	a, ok := numbers(v)
	b, fine := numbers(than)
	if !ok || !fine {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return a[i] < b[i]
		}
	}
	return false
}

func numbers(v string) (n [3]int, ok bool) {
	parts := strings.Split(strings.TrimPrefix(v, "v"), ".")
	if len(parts) != 3 {
		return n, false
	}
	for i, p := range parts {
		x, err := strconv.Atoi(p)
		if err != nil {
			return n, false
		}
		n[i] = x
	}
	return n, true
}
