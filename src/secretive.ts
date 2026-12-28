/** Passwords, keys and codes, and the words for them. */
export const SECRETS: RegExp[] = [
  /密码|口令|密钥|秘钥|私钥|令牌|验证码|助记词|凭证|凭据|パスワード|🔑|\b(?:pass(?:word|wd|code|phrase)|pwd|secrets?|tokens?|api[ _-]?keys?|private[ _-]?key|credentials?|cookies?|bearer|authorization|otp|2fa|psk)\b|_(?:token|secret|key|password)\b|\b(?:bw|op):\/?\/?\S|-----BEGIN|\bssh-(?:rsa|ed25519)\b|\b(?:gh[a-z]_|github_pat_|sk-|xox[a-z]-|AKIA|AIza|eyJ|glpat-|npm_|hf_)[\w-]{8,}|:\/\/[^\s/@:]+:[^\s/@]+@/iu,
  // Long and mixed: a key without a name.
  /(?=[\w+/-]*\d)(?=[\w+/-]*[a-z])(?=[\w+/-]*[A-Z])[\w+/-]{24,}/,
];
/** Does it hold a password, key or code, or the word for one? */
export const secretive = (text: string): boolean => SECRETS.some((re) => re.test(text));
