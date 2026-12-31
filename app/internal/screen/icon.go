package screen

// programs are the chat apps as this Mac knows them, the one to prefer first.
var programs = map[string][]string{
	"lark":     {"com.electron.lark", "com.larksuite.larkApp"},
	"wechat":   {"com.tencent.xinWeChat"},
	"dingtalk": {"com.alibaba.DingTalkMac"},
	"slack":    {"com.tinyspeck.slackmacgap"},
	"telegram": {"ru.keepcoder.Telegram", "com.tdesktop.Telegram"},
	"whatsapp": {"net.whatsapp.WhatsApp"},
}
