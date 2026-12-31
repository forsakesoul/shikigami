package owner

import "testing"

// Else every no in the other tests would mean nothing.
func TestCanAsk(t *testing.T) {
	if !load() {
		t.Fatal("LocalAuthentication is not there")
	}
}
