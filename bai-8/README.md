# Bài 8 · Chọn kênh cập nhật bảng điều khiển vận hành

**Chọn Server-Sent Events (SSE)** cho 40 màn hình. Server biết thời điểm dữ liệu thay đổi và có thể đẩy ngay qua HTTP. Phía kho chỉ đọc dữ liệu. Không cần gửi lệnh nghiệp vụ ngược qua kênh này.

## A. Phân tích đầu vào và đầu ra

- Đầu vào từ nghiệp vụ gồm đơn mới với số tiền nguyên VND và thay đổi tồn kho gồm mã hàng (string), số lượng còn lại (number). Dữ liệu thay đổi trung bình mỗi 5 giây lúc cao điểm, 120 giây vào ban đêm và có thể đứng yên hàng giờ.
- Đầu ra của GET /dashboard/stream là luồng text/event-stream. Sự kiện snapshot chứa version, updated, orders, revenue (number), alerts (danh sách sku string và at number) và resolved (thêm resolvedAt number). Mốc thời gian là mili giây Unix. Sự kiện heartbeat mang thời gian server, không làm thay đổi số liệu.
- Mục tiêu là hiển thị cảnh báo trong 10 giây, kể cả khi không có đơn mới. Đồng hồ trên giao diện chạy độc lập với thời điểm cập nhật nghiệp vụ.

## B. So sánh ba lựa chọn

Giả định 40 màn hình chạy liên tục. Ước tính dưới đây chưa tính thời gian mạng, xử lý và hiển thị.

| Tiêu chí | Polling HTTP 5 giây | SSE | WebSocket |
|---|---|---|---|
| Độ trễ khi mạng ổn định | Chờ trung bình 2,5 giây, tối đa gần 5 giây với sự kiện phân bố đều | Đẩy khi có thay đổi, không chờ chu kỳ | Đẩy ngay, hỗ trợ hai chiều |
| Kết nối và tài nguyên | 8 GET/giây, 691.200 GET/ngày kể cả lúc rảnh. HTTP có thể tái sử dụng TCP | 40 luồng HTTP mở. Một bộ đếm heartbeat chung, 10 khung nhỏ/giây trung bình | 40 socket, lưu trạng thái phiên và xử lý ping/pong |
| Khi mất mạng | Chờ lượt kế tiếp, cần timeout để tránh request chồng nhau | EventSource tự nối, gửi lại toàn bộ trạng thái khi mở | WebSocket thuần cần tự viết retry. Socket.IO có retry nhưng cần khôi phục đăng ký |
| Vận hành | Dễ triển khai, cần xử lý cache, lỗi và tải theo đợt | Cần tắt buffering, gửi heartbeat, kiểm tra proxy | Cần cấu hình nâng cấp kết nối và quản lý vòng đời socket |
| Giới hạn 60 giây | Mỗi lần GET kết thúc nhanh | Heartbeat cách 4 giây chống idle timeout. Nếu có giới hạn cứng, mở luồng mới | Ping/pong chống idle timeout. Giới hạn cứng vẫn cần nối lại |

**Cách tính.** Polling gửi 40 × 86.400 / 5 = 691.200 yêu cầu/ngày. Trong một giờ đêm có 28.800 GET nhưng chỉ khoảng 30 lần thay đổi, tương ứng 1.200 bản cập nhật hữu ích cho 40 màn hình. SSE đẩy khoảng 1.200 bản dữ liệu và 36.000 heartbeat nhỏ trong giờ đó. Vì vậy lợi ích là giảm xử lý HTTP và gửi lại dữ liệu thừa, không mặc định giảm số khung mạng. Cao điểm có khoảng 40 / 5 = 8 lượt nhận bản cập nhật mỗi giây.

**Quyết định.** Polling 5 giây đủ nhanh khi mạng tốt nhưng lãng phí lúc rảnh. WebSocket có lợi nếu sau này nhân viên cần điều khiển qua cùng kết nối. SSE phù hợp luồng hiện tại. Chọn heartbeat 4 giây để phát hiện cả kết nối treo sớm hơn mốc 10 giây. Nếu cân bằng tải giới hạn tuyệt đối 60 giây, không heartbeat nào kéo dài được chính kết nối đó. Client mở lại và lấy trạng thái mới nhất, tương đương khoảng 40 lần mở lại mỗi phút.

## C. Thiết kế và triển khai

1. [DashboardService](../src/dashboard/dashboard.service.ts) tập hợp số liệu trong RAM. Đơn mới và thay đổi tồn kho kích hoạt cập nhật ngay, không đợi heartbeat. Mã vừa hết hàng được thêm một lần và xóa khi bổ sung.
2. [Controller](../src/dashboard/dashboard.controller.ts) phục vụ trang và luồng SSE. Mỗi kết nối nhận snapshot ngay, kể cả khi đêm không có thay đổi. Server gửi no-cache và X-Accel-Buffering: no. Khi triển khai cần kiểm tra proxy thực sự truyền từng khung ngay.
3. [Giao diện](../client/dashboard.html) thay toàn bộ dữ liệu theo snapshot, không cộng dồn khi nối lại. Server giữ tối đa 20 lần bổ sung gần đây. Trang hiển thị 3 lần mới nhất để thấy cả sự cố đã xử lý trong lúc mất mạng.
4. Khi mất kết nối, trang đánh dấu dữ liệu có thể cũ. EventSource thử lại sau khoảng 1–1,5 giây. Nếu 6,5 giây không có khung nào, bộ kiểm tra mỗi 0,5 giây đóng luồng cũ và tạo luồng mới. Khi client rời hoặc không đọc kịp, server giải phóng luồng.
5. Mất mạng 3 giây cộng tối đa khoảng 1,5 giây chờ retry còn khoảng 5,5 giây cho các bước khác nếu lỗi được phát hiện ngay. Với mạng đứt dài, tab bị treo hoặc proxy giữ dữ liệu, không thể cam kết tuyệt đối 10 giây. Cần đo đầu cuối tại kho và bổ sung kênh báo động độc lập nếu SLA bắt buộc cả khi mất mạng.

## Chạy và kiểm chứng

Từ thư mục websocket-gateway dùng Node.js 24. Chạy npm ci khi mới tải repo.

```bash
npm run build
node --experimental-eventsource test/bai-8.mjs
npm run start:dev
```

Mở [dashboard](http://localhost:3000/dashboard). Để xem nhanh trong PowerShell, đặt `$env:DASHBOARD_DEMO='peak'` trước khi khởi động. Chế độ night tạo đơn mỗi 120 giây, peak mỗi 5 giây, off dừng dữ liệu mẫu. Mặc định dùng giờ Việt Nam, ban đêm từ 22h đến trước 6h.

[Test tích hợp](../test/bai-8.mjs) chạy khoảng 70 giây với 40 EventSource thật trên máy cục bộ. Test mô phỏng giới hạn thời gian ở lớp HTTP và đo từ lúc server phát hiện hết hàng tới khi client nhận dữ liệu. [Log kèm thời gian UTC](demo.log). Đây là bản thực hành một tiến trình với dữ liệu mẫu, chưa có phân quyền, cơ sở dữ liệu lâu dài hay cân bằng tải thật.

### Kết quả đo cục bộ

Sau 64 giây yên lặng, màn hình kiểm tra idle timeout nhận 16 heartbeat và không bị ngắt. Màn hình bị buộc đóng ở giây 60 tự mở lại thành công. Cảnh báo tới 40/40 client trong tối đa 10 ms. Khi một client mất mạng 3 giây, toàn bộ nhóm nhận đủ cảnh báo sau 4.165 ms. Đã kiểm tra cả cảnh báo được xử lý trong lúc mất mạng. Đóng tất cả client còn 0 luồng.
