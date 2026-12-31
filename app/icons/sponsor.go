//go:build !ios && !android

package icons

import (
	_ "embed"

	"github.com/egoist/mygo/ui"
	_ "golang.org/x/image/webp"
)

// The codes to support the project with, the same as in the README. The phone
// apps are built without them.
var (
	//go:embed sponsor/wechat.webp
	wechatPay []byte
	//go:embed sponsor/alipay.webp
	alipay []byte
)

// Codes are those of WeChat Pay and Alipay.
func Codes() (wechat, ali *ui.Bitmap, err error) {
	if wechat, err = ui.DecodeBitmap(wechatPay); err != nil {
		return nil, nil, err
	}
	ali, err = ui.DecodeBitmap(alipay)
	return wechat, ali, err
}
