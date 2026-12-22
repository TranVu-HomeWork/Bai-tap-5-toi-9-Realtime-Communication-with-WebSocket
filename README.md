# Module 6 · Session 2 · Realtime Communication with WebSocket

Chạy `npm run start:dev` để mở chung hai namespace `/orders` và `/drivers` trên cổng 3000 mặc định. Các bài kiểm thử tự khởi động NestJS trên cổng tạm sau khi build.

## Bài 5 · Chỉ gửi trạng thái cho tab theo dõi đúng đơn

[Gateway đã sửa](src/order/order.gateway.ts) · [Kiểm thử tích hợp](test/bai-5.mjs)

### 1. Tái hiện lỗi

| Kịch bản | Trước khi sửa | Kết quả đúng và đã kiểm tra sau khi sửa |
|---|---|---|
| Mở 3 tab. A theo dõi 1024, B theo dõi 2048, C chỉ kết nối. Server chuyển 1024 sang DANG_GIAO. | A, B, C đều nhận order:updated của 1024. | Chỉ A nhận một sự kiện. B và C nhận 0. |
| Mở lần lượt 50 kết nối mới. Mỗi kết nối theo dõi 1024, chờ ACK rồi đóng. Đợi server xử lý ngắt trước lần tiếp theo. | Không còn socket hay phòng nhưng Map tracked vẫn chứa 50 mục. | 0 socket, 0 phòng, không còn Map riêng. |

Lỗi thứ nhất do server.emit gửi tới toàn namespace. Map có lưu lựa chọn của tab nhưng không được dùng khi phát sự kiện. Lỗi thứ hai do handleDisconnect chỉ ghi log. Các ID cũ tích lũy trên server. Phép thử này chưa xác định nguyên nhân trình duyệt chậm.

### 2. Luồng đã sửa

1. Client kết nối namespace /orders và gửi order:track với một chuỗi mã đơn. Gateway kiểm tra định dạng trước khi thay đổi phòng.
2. Khi chuyển đơn, tab rời phòng đơn cũ và vào phòng mới, ví dụ order:1024. Đăng ký lại cùng đơn không nhân đôi sự kiện.
3. Khi trạng thái thay đổi, nghiệp vụ trên server gọi notifyStatusChanged('1024', 'DANG_GIAO'). Gateway dùng `this.server.to('order:1024').emit(...)` để chỉ gửi tới thành viên phòng này.
4. Socket.IO tự xóa socket khỏi các phòng khi mất kết nối. Không cần quản lý thêm Map theo client.id.

Phạm vi bài tập là lọc theo đăng ký. Gateway chưa xác thực khách hàng hoặc kiểm tra quyền sở hữu. Khi dùng dữ liệu thật, cần xác thực phiên và đối chiếu chủ đơn trước khi cho vào phòng.

### 3. Chạy thử với Node.js 24

```bash
npm ci
node test/bai-5.mjs --before
npm run build
node test/bai-5.mjs
```

Lệnh --before mô phỏng logic lỗi của đề với Socket.IO trên loopback. Test thành công khi tái hiện được cả hai lỗi. Lệnh cuối khởi động ứng dụng NestJS đã biên dịch trên cổng tạm, tạo các client Socket.IO thật và gọi notifyStatusChanged từ server. Test còn kiểm tra mã trống, hai tab chung đơn, đăng ký lặp và đổi đơn. Không cần mở 50 tab thủ công.

### 4. Thử đăng ký trên Postman

Chạy `npm run start:dev`, mở ba tab Socket.IO tới `ws://localhost:3000/orders`. Bật lắng nghe `message` và `order:updated`. A gửi Text `1024`, B gửi Text `2048` trên event `order:track`. C chỉ kết nối. Event `message` xác nhận đăng ký. Dùng bài test tích hợp ở trên để tạo cập nhật và kiểm tra người nhận. Client không có quyền phát lệnh thay đổi trạng thái qua Gateway.

## 5. Ảnh kết quả kiểm thử Bài 5

![Kết quả kiểm thử Socket.IO Bài 5 – 1](img/Screenshot%202026-12-22%20%28bai-5%29%201.png)

![Kết quả kiểm thử Socket.IO Bài 5 – 2](img/Screenshot%202026-12-22%20%28bai-5%29%202.png)

## Bài 6 · Tự kết nối lại cho tài xế

[Hướng dẫn và kết quả](bai-6/README.md) · [Client](client/driver-client.ts) · [Server](src/driver/driver.gateway.ts) · [Log](bai-6/demo.log)

Chạy `node test/bai-6.mjs` để thử mất mạng 15 giây, 10 lần chập chờn trong 30 giây và kiểm tra trạng thái offline khi tài xế ngừng phản hồi.


### Minh chứng Bài 6

Tài xế B tự kết nối lại, vào đúng phòng và nhận đơn DH-B sau 10 lần thử.

![Tài xế B tự kết nối lại, vào đúng phòng và nhận đơn DH-B sau 10 lần thử](img/Screenshot%202026-12-22%20%28bai-6%29.png)

## Bài 7 · Chat hỗ trợ khách hàng

[Thiết kế và bảng sự kiện](bai-7/README.md) · [ChatGateway](src/chat/chat.gateway.ts) · [Giao diện](client/chat.html) · [Log kiểm thử](bai-7/demo.log)

Chạy `npm run build` rồi `node test/bai-7.mjs`. Để chat trực tiếp, chạy `npm run start:dev`, mở [khách An](http://localhost:3000/support?as=demo-a) và [nhân viên Lan](http://localhost:3000/support?as=staff-1) ở hai cửa sổ. Chọn An trong hàng chờ của Lan.

### Minh chứng Bài 7

Khách An hỏi về đơn 1024 và thấy dấu Đã xem.

![Khách An hỏi về đơn 1024 và thấy dấu Đã xem](img/Screenshot%202026-12-22%20%28bai-7%29%201.png)

Nhân viên Lan thấy thông báo An đang soạn tin.

![Nhân viên Lan thấy thông báo An đang soạn tin](img/Screenshot%202026-12-22%20%28bai-7%29%202.png)

Khách trở lại hàng chờ khi nhân viên rời phiên.

![Khách trở lại hàng chờ khi nhân viên rời phiên](img/Screenshot%202026-12-22%20%28bai-7%29%203.png)

## Bài 8 · Bảng điều khiển vận hành

[Phân tích polling, SSE và WebSocket](bai-8/README.md) · [Giao diện](client/dashboard.html) · [Log 40 kết nối](bai-8/demo.log)

Chạy `npm run start:dev` rồi mở [dashboard](http://localhost:3000/dashboard). Trang nhận số đơn, doanh thu và cảnh báo hết hàng qua SSE. Test tự động kiểm tra 64 giây không đổi dữ liệu, giới hạn cứng 60 giây và mất mạng 3 giây.

## Bài 9 · Trung tâm điều phối giao hàng

[Đặc tả, sơ đồ và bảng sự kiện](bai-9/README.md) · [Giao diện](client/dispatch.html) · [Log kiểm thử](bai-9/demo.log)

Chạy `npm run build`, sau đó `node test/bai-9.mjs`. Để demo trên trình duyệt, chạy `node bai-9/start.mjs` và mở các liên kết OP, C1, D1 trong Terminal. Dùng thêm C2 và D2 để thử chuyển đơn khi có sự cố.
