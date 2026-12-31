//go:build ios || android

package icons

import (
	"errors"

	"github.com/egoist/mygo/ui"
)

// Codes are not in the phone apps.
func Codes() (wechat, ali *ui.Bitmap, err error) {
	return nil, nil, errors.ErrUnsupported
}
