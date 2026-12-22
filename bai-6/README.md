# Bài 6 · Tự kết nối lại cho tài xế ShopFast

Từ thư mục websocket-gateway, dùng Node.js 24. Chạy npm ci khi mới tải repo.

```bash
npm run build
node test/bai-6.mjs
```

Demo khoảng 30 giây. Hai client Socket.IO thật chạy song song với ứng dụng NestJS chung của Bài 5 và 6 trên cổng tạm. Proxy TCP cục bộ mô phỏng ngắt mạng, không cần tắt Wi-Fi hoặc khởi động server thủ công. Token và phân công khu vực đều là dữ liệu mẫu.

## Năm phần bổ sung

| Vị trí | Cách xử lý |
|---|---|
| 1 | [Client](../client/driver-client.ts) bật reconnection. Socket.IO tự thử khi mất đường truyền. Lệnh disconnect chủ động sẽ dừng. |
| 2 | Tối đa 12 lần mỗi đợt mất kết nối. Chờ cơ sở 1,5 → 3 → 6 → 10 giây, dao động ngẫu nhiên 25% và trần 10 giây. Không tạo vòng retry riêng. Sau khi kết nối thành công, bộ đếm bắt đầu lại cho đợt sau. |
| 3 | Mỗi lần connect đều gửi driver:subscribe. Server xác định phòng cá nhân và khu vực từ phiên rồi trả ACK. Chỉ hiện sẵn sàng sau ACK. Listener order:new đăng ký một lần để tránh nhận trùng. |
| 4 | Hiện mất kết nối, số lần thử, hết lượt hoặc đã sẵn sàng qua hàm show. Demo hiển thị ở Terminal. |
| 5 | [Server](../src/driver/driver.gateway.ts) gửi ping mỗi 3 giây, chờ pong 4 giây. Khi mất tín hiệu im lặng, phát hiện sau khoảng 4–7 giây. Online khi phòng cá nhân còn ít nhất một kết nối đã đăng ký. |

## Kết quả kiểm thử

[Chương trình kiểm thử](../test/bai-6.mjs) · [Log đầy đủ](demo.log)

- Cả hai Gateway dùng chung Socket.IO server. Khi tài xế đang thử kết nối lại, tab /orders vẫn nhận được cập nhật đơn 1024.
- A mất mạng 15 giây, thử lại 4 lần, khôi phục driver:A và zone:HN, nhận DH-A ở 19,99 giây. Từ lúc ngừng phản hồi đến lúc offline là 6,95 giây.
- B mất mạng 10 lần trong khoảng 30 giây, thử lại 10 lần, khôi phục driver:B và zone:HCM, nhận DH-B một lần.
- Thời gian có thể khác do jitter. Đây là mô phỏng cục bộ, chưa có cơ chế phát lại đơn phát sinh trong lúc mất mạng.

## Dùng chung với Bài 5

Chạy npm run start:dev ở thư mục gốc. Client nhận URL gốc http://localhost:3000 và tự nối vào /drivers. Phiên mẫu dùng auth.token là demo-A hoặc demo-B. Gateway /orders vẫn hoạt động trên cùng cổng. Hai namespace dùng chung [cấu hình heartbeat](../src/socket-options.ts).
