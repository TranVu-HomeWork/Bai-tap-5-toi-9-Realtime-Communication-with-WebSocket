# Module 6 · Session 2 · Realtime Communication with WebSocket

Báo cáo thực hành Bài 5–9 của ShopFast. Bốn chức năng hai chiều dùng Socket.IO. Bảng điều khiển vận hành dùng Server-Sent Events (SSE) vì màn hình chỉ nhận dữ liệu. Cả năm bài chạy trong cùng ứng dụng NestJS.

| Bài | Kênh | Kết quả kiểm thử cục bộ | Tài liệu |
|---|---|---|---|
| 5 · Theo dõi đơn | `/orders` | Đúng phòng, không còn socket và phòng sau 50 lần đóng | [Gateway](src/order/order.gateway.ts) |
| 6 · Ứng dụng tài xế | `/drivers` | Tự nối lại sau 15 giây mất mạng, khôi phục đúng phòng | [Báo cáo](bai-6/README.md) |
| 7 · Chat hỗ trợ | `/chat` | Hai tab nhận đủ tin, không trùng, không lộ tin sang khách khác | [Bảng sự kiện](bai-7/README.md) |
| 8 · Dashboard | `/dashboard/stream` | 40/40 màn hình nhận cảnh báo, tự phục hồi khi đường truyền bị ngắt | [So sánh kiến trúc](bai-8/README.md) |
| 9 · Điều phối giao hàng | `/dispatch` | 5 kết nối thuộc 3 vai, chặn sai quyền và chuyển đơn khi mất liên lạc | [Sơ đồ và hợp đồng](bai-9/README.md) |

## Chạy từ thư mục gốc

Dùng Node.js 24 và npm. Cài thư viện lần đầu, sau đó biên dịch lại mỗi khi sửa mã TypeScript.

```bash
npm ci
npm run build
```

### Mở giao diện

- **Bài 5–8** chạy `npm run start:dev`. Mở [chat khách An](http://localhost:3000/support?as=demo-a), [chat nhân viên Lan](http://localhost:3000/support?as=staff-1) hoặc [dashboard](http://localhost:3000/dashboard).
- **Bài 9** dừng server cũ bằng Ctrl+C rồi chạy `node bai-9/start.mjs`. Cuộn lên đầu Terminal tìm các dòng OP, C1, D1. Giữ Ctrl và nhấp từng link để mở ba vai. Lệnh này tắt bộ tạo số liệu mẫu của dashboard.
- Các link localhost dùng cổng mặc định 3000. Dữ liệu thực hành nằm trong RAM và được đặt lại khi khởi động lại.

### Chạy kiểm thử độc lập

Sau khi build, mỗi lệnh tự mở server trên cổng tạm. Không cần mở Postman hay tắt Wi-Fi.

```bash
node test/bai-5.mjs --before
node test/bai-5.mjs
node test/bai-6.mjs
node test/bai-7.mjs
node --experimental-eventsource test/bai-8.mjs
node test/bai-9.mjs
```

Bài 6 mất khoảng 30 giây, Bài 8 khoảng 70 giây. Lệnh đầu chủ động tái hiện lỗi. Các thời gian dưới đây lấy từ log của từng bài và có thể thay đổi giữa các lần chạy.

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

**Trước khi sửa · Cả ba tab nhận đơn 1024 và Map còn 50 mục**

![Trước khi sửa · Cả ba tab nhận đơn 1024 và Map còn 50 mục](img/Screenshot%202026-12-22%20%28bai-5%29%201.png)

**Sau khi sửa · Chỉ tab A nhận đơn 1024 và số phòng về 0**

![Sau khi sửa · Chỉ tab A nhận đơn 1024 và số phòng về 0](img/Screenshot%202026-12-22%20%28bai-5%29%202.png)

## Bài 6 · Tài xế tự kết nối lại

[Client](client/driver-client.ts) đăng ký lại phòng cá nhân và khu vực sau mỗi lần kết nối. [Gateway](src/driver/driver.gateway.ts) xác định phòng từ phiên mẫu. Thời gian chờ tăng dần, có độ lệch ngẫu nhiên và giới hạn 12 lần thử mỗi đợt.

Tài xế A mất mạng 15 giây rồi nhận DH-A. Tài xế B trải qua 10 lần chập chờn trong 30 giây và nhận DH-B một lần. Trong thời gian đó, kênh đơn hàng vẫn gửi đúng cập nhật 1024.

[Kiểm thử](test/bai-6.mjs) · [Log có mốc thời gian](bai-6/demo.log)

**Tài xế B trở lại đúng phòng và nhận đơn mới**

![Tài xế B trở lại đúng phòng và nhận đơn mới](img/Screenshot%202026-12-22%20%28bai-6%29.png)

## Bài 7 · Chat hỗ trợ khách hàng

Mở An ở hai tab và Lan ở một cửa sổ khác. Lan chọn An trong hàng chờ. [ChatGateway](src/chat/chat.gateway.ts) đồng bộ tin theo phiên, lọc mã trùng và chỉ nhận xác nhận đã xem từ phía đối diện. Khi Lan rời phiên, khách quay lại hàng chờ và nhân viên khác có thể tiếp nhận lịch sử.

Trong [log kiểm thử](bai-7/demo.log), chiều khách gửi mất 4 ms, chiều nhân viên trả lời mất 2 ms. Chỉ báo soạn tin tắt sau 3.012 ms. Server từ chối chuỗi rỗng, toàn khoảng trắng và tin 20.000 ký tự.

[Giao diện](client/chat.html) · [Kiểm thử](test/bai-7.mjs)

**Khách An theo dõi phản hồi và dấu đã xem**

![Khách An theo dõi phản hồi và dấu đã xem](img/Screenshot%202026-12-22%20%28bai-7%29%201.png)

**Nhân viên Lan thấy An đang soạn tin**

![Nhân viên Lan thấy An đang soạn tin](img/Screenshot%202026-12-22%20%28bai-7%29%202.png)

**Khách trở lại hàng chờ sau khi nhân viên rời phiên**

![Khách trở lại hàng chờ sau khi nhân viên rời phiên](img/Screenshot%202026-12-22%20%28bai-7%29%203.png)

## Bài 8 · Bảng điều khiển vận hành

[DashboardService](src/dashboard/dashboard.service.ts) phát số đơn, doanh thu và cảnh báo tồn kho qua SSE. Heartbeat mỗi 4 giây giữ luồng hoạt động khi không có dữ liệu mới. Nếu bộ cân bằng tải buộc đóng sau 60 giây, EventSource tự nối lại và lấy trạng thái hiện tại.

Để xem dữ liệu thay đổi mỗi 5 giây, chạy trong PowerShell khi server đang dừng.

```powershell
$env:DASHBOARD_DEMO='peak'
npm run start:dev
```

**Dashboard lúc khởi động · Chưa có đơn hoặc cảnh báo**

![Dashboard lúc khởi động · Chưa có đơn hoặc cảnh báo](img/Screenshot%202026-12-22%20%28bai-8%29%201.png)

**Dashboard sau 6 đơn · Doanh thu 1.125.000 đồng, hai mã hết hàng**

![Dashboard sau 6 đơn · Doanh thu 1.125.000 đồng, hai mã hết hàng](img/Screenshot%202026-12-22%20%28bai-8%29%202.png)

**Bắt đầu kiểm thử 40 kết nối với 64 giây không thay đổi dữ liệu**

![Bắt đầu kiểm thử 40 kết nối với 64 giây không thay đổi dữ liệu](img/Screenshot%202026-12-22%20%28bai-8%29%203.png)

[Log đầy đủ](bai-8/demo.log) ghi nhận 16 heartbeat, cảnh báo chậm nhất 10 ms và khôi phục sau 4.165 ms khi mất mạng 3 giây. [Bài kiểm thử](test/bai-8.mjs) đo đến lúc client nhận dữ liệu trên máy cục bộ. Đây chưa phải số đo tại kho thực tế.

## Bài 9 · Trung tâm điều phối giao hàng

Mỗi liên kết demo chứa token riêng và chỉ có hiệu lực trong lần chạy hiện tại. Không chia sẻ link hoặc chụp token. Nếu chỉ thấy dòng Nest application successfully started, hãy kiểm tra đã dùng `node bai-9/start.mjs` và cuộn lên tìm dòng bắt đầu bằng OP.

1. Mở OP, C1, D1. OP chọn **Giao cho D1** trên đơn 1024.
2. D1 chọn **Bắt đầu giao**, nhập lý do và chọn **Báo sự cố**. C1 thấy tiến độ của đơn mình. Lý do nội bộ chỉ hiện cho tài xế phụ trách và OP.
3. Đóng D1. Mở D2, tiếp tục rồi hoàn thành đơn 2048. OP có thể chuyển đơn 1024 sang D2. D1 khi trở lại không thể cập nhật đơn cũ.

[Gateway](src/dispatch/dispatch.gateway.ts) · [Nghiệp vụ](src/dispatch/dispatch.service.ts) · [Hợp đồng](src/dispatch/events.ts) · [Kiểm thử](test/bai-9.mjs) · [Log](bai-9/demo.log)

**Điều phối viên OP · Đơn 1024 đang chờ, đơn 2048 gặp sự cố tại Cầu Giấy**

![Điều phối viên OP · Đơn 1024 đang chờ, đơn 2048 gặp sự cố tại Cầu Giấy](img/Screenshot%202026-12-22%20%28bai-9%29%201.png)

**Khách C1 · Chỉ thấy đơn 1024**

![Khách C1 · Chỉ thấy đơn 1024](img/Screenshot%202026-12-22%20%28bai-9%29%202.png)

**Tài xế D1 · Đang rảnh và chờ phân công**

![Tài xế D1 · Đang rảnh và chờ phân công](img/Screenshot%202026-12-22%20%28bai-9%29%203.png)

**Kiểm thử ba vai · Chặn sai quyền, chuyển đơn và giải phóng kết nối**

![Kiểm thử ba vai · Chặn sai quyền, chuyển đơn và giải phóng kết nối](img/Screenshot%202026-12-22%20%28bai-9%29.png)
