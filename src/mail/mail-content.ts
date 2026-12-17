export type SecurityMail = {
  accountId: string;
  to: string;
  kind: 'verify' | 'reset' | 'changed';
  url?: string;
  binding?: string;
  version?: number;
  from?: string;
  content?: { subject: string; text: string; html: string };
};
export function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
}
export function securityMailContent(mail: SecurityMail) {
  const verify = mail.kind === 'verify',
    changed = mail.kind === 'changed';
  const title = changed
    ? 'Mật khẩu Skull đã thay đổi'
    : verify
      ? 'Xác minh email khôi phục Skull'
      : 'Đặt lại mật khẩu Skull';
  const body = changed
    ? 'Mật khẩu tài khoản Skull của bạn vừa được đổi. Nếu bạn không thực hiện, hãy liên hệ quản trị viên ngay.'
    : verify
      ? 'Xác nhận địa chỉ này để bạn có thể tự lấy lại mật khẩu Skull khi cần.'
      : 'Bạn vừa yêu cầu đặt lại mật khẩu Skull. Bấm nút bên dưới để chọn mật khẩu mới.';
  const button = verify ? 'Xác minh email' : 'Đặt lại mật khẩu';
  const note = changed
    ? 'Các phiên đăng nhập web cũ đã kết thúc.'
    : 'Link chỉ dùng một lần và hết hạn sau 15 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.';
  const action =
    mail.url && !changed
      ? `<p style="margin:28px 0"><a href="${escapeHtml(mail.url)}" style="display:inline-block;background:#b8e6b6;color:#18202a;text-decoration:none;font-weight:bold;padding:14px 20px;border:2px solid #080a15">${button} →</a></p><p style="font-size:12px;overflow-wrap:anywhere">Nếu nút không mở được, sao chép đường dẫn này:<br>${escapeHtml(mail.url)}</p>`
      : '';
  return {
    subject: title,
    text: `SKULL MEMBER\n\n${title}\n\n${body}\n\n${mail.url || ''}\n\n${note}`,
    html: `<!doctype html><html lang="vi"><body style="margin:0;background:#111424;padding:32px 16px;font-family:Arial,sans-serif;color:#f4eddb"><div style="max-width:500px;margin:auto;background:#1c2137;border:2px solid #454d6a;padding:28px"><p style="font-family:monospace;color:#c5b5f4;letter-spacing:2px;font-size:12px">▣ SKULL MEMBER</p><h1 style="font-size:24px;line-height:1.4">${title}</h1><p style="line-height:1.7;color:#c1c4d5">${body}</p>${action}<p style="font-size:12px;line-height:1.7;color:#aaaec6">${note}</p></div></body></html>`,
  };
}
