package icons

import (
	"bytes"
	"os"
	"testing"
)

// Money goes where the README says.
func TestCodesAreThoseOfTheReadme(t *testing.T) {
	for name, ours := range map[string][]byte{"wechat": wechatPay, "alipay": alipay} {
		theirs, err := os.ReadFile("../../docs/assets/sponsor/" + name + ".webp")
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(ours, theirs) {
			t.Errorf("%s is not the code in docs/assets/sponsor", name)
		}
	}
	if _, _, err := Codes(); err != nil {
		t.Error(err)
	}
}
