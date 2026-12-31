package words

import (
	_ "embed"
	"strings"
)

//go:embed testflight.txt
var testFlight string

// TestFlight is the public link to the iPhone app, or "" while there is none.
// The website and a test of both READMEs read the same file.
var TestFlight = strings.TrimSpace(testFlight)
