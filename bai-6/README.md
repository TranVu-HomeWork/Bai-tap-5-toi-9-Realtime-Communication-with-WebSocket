# Bài 6 · Tự kết nối lại cho tài xế ShopFast

Từ thư mục websocket-gateway, dùng Node.js 24. Chạy npm ci khi mới tải repo.

```bash
node bai-6/demo.mjs
```

Demo khoảng 30 giây. Hai client Socket.IO thật chạy song song với server riêng trên cổng tạm. Proxy TCP cục bộ mô phỏng ngắt mạng, không cần tắt Wi-Fi hoặc khởi động NestJS. Token và phân công khu vực đều là dữ liệu mẫu.

## Năm phần bổ sung

| Vị trí | Cách xử lý |
|---|---|
| 1 | [Client](driver-client.ts) bật reconnection. Socket.IO tự thử khi mất đường truyền. Lệnh disconnect chủ động sẽ dừng. |
| 2 | Tối đa 12 lần mỗi đợt mất kết nối. Chờ cơ sở 1,5 → 3 → 6 → 10 giây, dao động ngẫu nhiên 25% và trần 10 giây. Không tạo vòng retry riêng. Sau khi kết nối thành công, bộ đếm bắt đầu lại cho đợt sau. |
| 3 | Mỗi lần connect đều gửi driver:subscribe. Server xác định phòng cá nhân và khu vực từ phiên rồi trả ACK. Chỉ hiện sẵn sàng sau ACK. Listener order:new đăng ký một lần để tránh nhận trùng. |
| 4 | Hiện mất kết nối, số lần thử, hết lượt hoặc đã sẵn sàng qua hàm show. Demo hiển thị ở Terminal. |
| 5 | [Server](driver-server.ts) gửi ping mỗi 3 giây, chờ pong 4 giây. Khi mất tín hiệu im lặng, phát hiện sau khoảng 4–7 giây. Online khi phòng cá nhân còn ít nhất một kết nối đã đăng ký. |

## Kết quả kiểm thử

[Chương trình kiểm thử](demo.mjs) · [Log đầy đủ](demo.log)

- A mất mạng 15 giây. Các lần thử tại 1,67 s, 4,97 s, 11,50 s và 21,51 s. Sau khi mạng trở lại, client chờ đến lần thử kế tiếp, tự vào lại driver:A và zone:HN rồi nhận DH-A ở 21,56 s.
- A ngừng gửi dữ liệu lúc 21,60 s mà không đóng TCP. Server ghi nhận offline lúc 28,56 s, sau 6,96 s.
- B bật tắt mạng 10 lần trong khoảng 30 giây, tổng cộng 10 lần thử lại. Khôi phục driver:B và zone:HCM, nhận DH-B một lần. Test kiểm tra khoảng cách giữa các lần thử, đúng phòng, đúng đơn và không còn phòng sau khi đóng.
- Thời điểm có thể khác giữa các lần chạy do jitter. Đây là thử nghiệm hai client, chưa đo tải cả đội xe. Demo kiểm tra đơn mới phát sau khi nối lại. Đơn phát trong lúc mất mạng cần cơ chế lưu và đồng bộ riêng.
