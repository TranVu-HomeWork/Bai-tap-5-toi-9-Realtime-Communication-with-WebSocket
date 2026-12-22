# Bài 9 · Trung tâm điều phối giao hàng ShopFast

## 1. Phạm vi

- Đơn 1024 của C1 chờ tại Kho Hà Nội. Điều phối viên cần thấy ngay tài xế nào đang kết nối và chưa có đơn để phân công.
- Đơn 2048 của C2 gặp sự cố xe hỏng tại Cầu Giấy. Màn hình điều phối hiển thị điểm ghi nhận gần nhất, lý do và tài xế. Có thể chuyển đơn gặp sự cố hoặc mất liên lạc cho tài xế rảnh để tránh giao trùng.
- Khách cần biết tiến độ của mình. Tài xế chỉ xử lý chuyến hiện tại. Mỗi tài xế nhận tối đa một đơn chưa hoàn tất. Địa điểm là mốc nghiệp vụ mẫu, chưa theo dõi GPS.

## 2. Chạy thử đồng thời

Dùng Node.js 24 ở thư mục websocket-gateway. Chạy npm ci nếu mới tải repo. Dừng server khác trên cổng 3000 trước khi chạy demo.

```bash
npm run build
node test/bai-9.mjs
node bai-9/start.mjs
```

Mở các liên kết riêng trong Terminal ở các tab khác nhau. Link có token cho đúng một vai. Không chụp hoặc chia sẻ token. Chỉ chụp giao diện đã mở. Khi khởi động lại, dùng link mới.

1. Mở OP, C1, D1. OP thấy toàn bộ bảng, C1 chỉ thấy 1024, D1 đang rảnh. Mở thêm D2 và C2 để xem tình huống xe hỏng.
2. OP chọn **Giao cho D1** trên đơn 1024. D1 chọn **Bắt đầu giao**, nhập “Đường bị ngập” rồi chọn **Báo sự cố**. C1 thấy trạng thái gặp sự cố, OP thấy thêm lý do nội bộ.
3. Đóng tab D1. OP thấy D1 ngoại tuyến. Ở D2, chọn **Tiếp tục giao** rồi **Xác nhận đã giao** cho 2048. OP chọn **Chuyển cho D2** trên 1024. Mở lại link D1 để kiểm tra đơn cũ không còn trong danh sách.
4. Mở /dispatch trong cửa sổ riêng tư không có token. Kết nối bị từ chối trước khi cấp phòng hoặc phát dữ liệu.

## 3. Kiến trúc

```mermaid
flowchart LR
  UI[Ba vai trên giao diện] -->|auth.token| Auth{Xác thực namespace /dispatch}
  Auth -->|Sai| Reject[connect_error]
  Auth -->|Đúng| G[DispatchGateway]
  E[events.ts] --> G
  G -->|Actor và lệnh| S[DispatchService]
  S -->|Kiểm tra quyền, phiên bản và trạng thái| M[(Đơn trong RAM)]
  M --> S
  S -->|Dữ liệu theo vai| G
  G -->|actor:OP| OP[Bảng điều phối]
  G -->|actor:C1 hoặc C2| C[Đơn của khách]
  G -->|actor:D1 hoặc D2| D[Chuyến của tài xế]
```

[Hợp đồng](../src/dispatch/events.ts) · [Gateway](../src/dispatch/dispatch.gateway.ts) · [Nghiệp vụ](../src/dispatch/dispatch.service.ts) · [Controller](../src/dispatch/dispatch.controller.ts) · [Giao diện](../client/dispatch.html)

## 4. Hợp đồng sự kiện

Tất cả sự kiện nghiệp vụ bên dưới thuộc namespace /dispatch. Trang HTTP chỉ cung cấp giao diện. Quyền do server tra theo token ngẫu nhiên của phiên, không lấy từ payload.

| Sự kiện | Chiều | Dữ liệu | Phạm vi |
|---|---|---|---|
| dispatch:session | Server → client | {role: customer hoặc driver hoặc operator, id: string} | Socket vừa xác thực |
| dispatch:board | Server → client | {orders: Delivery[], drivers: DriverState[]} | OP |
| customer:orders | Server → client | CustomerOrder[] | Khách sở hữu đơn |
| driver:jobs | Server → client | Job[] | Tài xế đang được giao, bỏ đơn DONE |
| dispatch:assign | Client → server | {id: string, version: number, driver: string} | OP gửi, server xét người nhận rảnh và online |
| driver:progress | Client → server | {id: string, version: number} | Tài xế của đơn |
| driver:block | Client → server | {id: string, version: number, reason: string} | Tài xế của đơn, lý do 1–160 ký tự sau trim |
| dispatch:error | Server → client | string | Chỉ socket gửi lệnh sai |

- Delivery gồm id, owner, place, stage, reason kiểu string, driver kiểu string hoặc null, version kiểu number. DriverState gồm id kiểu string, online và free kiểu boolean.
- CustomerOrder chỉ gồm id, stage, place, version. Job là Delivery bỏ owner.
- Khi bắt tay, client gửi auth.token kiểu string. connect_error mang Error nếu sai. Kết nối lại sẽ nhận trạng thái mới nhất.
- WAITING → ASSIGNED → MOVING → DONE. Sự cố chuyển sang BLOCKED. Tài xế có thể tiếp tục sang MOVING hoặc OP chuyển sang ASSIGNED cho người khác. Mỗi thay đổi tăng version, lệnh cũ bị từ chối.

## 5. Ngắt mạng và kiểm thử

Socket.IO tự dọn phòng khi mất kết nối. Trạng thái online được suy ra từ phòng cá nhân, tránh đánh dấu offline khi một thiết bị khác vẫn kết nối. Giữ đơn khi mất mạng để OP quyết định chuyển. Nếu mất tín hiệu im lặng, cấu hình chung ping 3 giây và timeout 4 giây giúp phát hiện sau khoảng 4–7 giây.

[Test tích hợp](../test/bai-9.mjs) · [Log chạy thử](demo.log)

Năm client đồng thời. Test chặn token sai, lệnh giả vai và cập nhật cũ, kiểm tra trường dữ liệu theo vai, cắt kết nối D1 đột ngột, chuyển đơn và kiểm tra quyền sau nối lại. Khi đóng hết còn 0 socket và 0 phòng.

Demo dùng 5 tài khoản mẫu trong một tiến trình. Khởi động lại sẽ đặt lại đơn và token. Không dùng các token demo cho hệ thống thật. Các bài trước có namespace độc lập và không dùng dữ liệu điều phối.
