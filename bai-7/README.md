# Bài 7 · Chat hỗ trợ thời gian thực

[Gateway](../src/chat/chat.gateway.ts) · [Giao diện](../client/chat.html) · [Kiểm thử](../test/bai-7.mjs) · [Log có mốc thời gian](demo.log)

## 1. Chạy thử

Từ thư mục websocket-gateway, dùng Node.js 24 và chạy npm ci khi mới tải repo.

```bash
npm run build
node test/bai-7.mjs
npm run start:dev
```

1. Mở [khách An](http://localhost:3000/support?as=demo-a) ở hai tab và [nhân viên Lan](http://localhost:3000/support?as=staff-1) ở cửa sổ khác. Lan chọn An trong hàng chờ.
2. Gõ rồi dừng 3 giây, gửi một tin và trả lời từ phía Lan. Thử để tab nhận ở nền rồi chuyển sang tab đó để xem dấu đã xem.
3. Mở [khách Bình](http://localhost:3000/support?as=demo-b). Lan chuyển qua lại giữa hai phiên. Chọn **Trả về hàng chờ**, sau đó dùng [nhân viên Minh](http://localhost:3000/support?as=staff-2) để tiếp nhận và kiểm tra lịch sử.
4. Chọn **Đóng phiên** để kết thúc. Đóng tab khách chỉ ngắt kết nối, cho phép nối lại phiên cũ.

## 2. Đầu vào và đầu ra

Namespace `/chat`. C là client, S là server. Khi bắt tay, client gửi `auth.token: string`. Demo dùng demo-a, demo-b, staff-1, staff-2. Token không hợp lệ nhận connect_error với message kiểu string.

- Session gồm `id: string`, `customer: string`, `agent: string | null`. agent null nghĩa là chờ tiếp nhận.
- Message gồm `id: string`, `from: string`, `text: string`, `time: number` (mili giây Unix), `seen: boolean`.

| Sự kiện | Chiều | Dữ liệu | Ý nghĩa |
|---|---|---|---|
| open | C → S | Khách không gửi tham số, nhân viên gửi id string | Tạo, nối lại hoặc nhận phiên |
| sessions | S → C | Session[] | Danh sách phiên cho nhân viên |
| history | S → C | Session kèm me string, messages Message[] | Khôi phục nội dung tab vừa mở |
| state | S → C | Session | Thay đổi người phụ trách |
| send | C → S | {id: string, key: string, text: string} | Gửi tin có mã chống trùng |
| message | S → C | {id: string, message: Message} | Đồng bộ mọi thiết bị trong phiên |
| typing | C → S | id string | Phím vừa được gõ |
| typing | S → C | {id: string, from: string, active: boolean} | Bật hoặc tắt chỉ báo |
| seen | C → S | {id: string, messageId: string} | Tab nhận thông báo tin đã hiện |
| seen | S → C | {id: string, messageId: string} | Cập nhật dấu đã xem |
| leave | C → S | id string | Nhân viên trả phiên về hàng chờ |
| close:chat | C → S | id string | Thành viên kết thúc phiên |
| closed | S → C | id string | Xóa khung chat đang mở |
| chat:error | S → C | string | Thông báo lỗi dữ liệu hoặc quyền |
| disconnect | Socket.IO → hai đầu | reason string | Mất kết nối, kiểm tra thiết bị còn lại |

## 3. Thiết kế và vòng đời

1. Server ánh xạ token demo sang danh tính. Mỗi người có phòng user riêng để kiểm tra còn thiết bị nào kết nối. Nhân viên vào thêm phòng staff để nhận danh sách phiên.
2. Mỗi khách có tối đa một phiên mở trong Map của Gateway. UUID của phiên cũng là tên phòng. Mọi thiết bị của khách vào cùng phòng. Nhân viên có thể vào nhiều phòng, mỗi phòng chỉ có một nhân viên phụ trách.
3. Trước khi gửi, server kiểm tra thành viên và phòng. Từ chối chuỗi trống sau trim hoặc dài quá 2.000 đơn vị UTF-16. Server lưu và phát một lần cho cả phòng, kể cả bên gửi. Gửi lại cùng key từ cùng người trong phiên bị bỏ qua. Giao diện chỉ hiển thị bản server trả về, lọc trùng theo ID.
4. Mỗi lần gõ đặt lại bộ đếm 3 giây cho người gõ trong phiên. Gửi tin hoặc rời phiên sẽ tắt chỉ báo. Tab chỉ báo đã xem khi đúng phiên, trang hiện, có tiêu điểm và tin nằm trong vùng nhìn thấy. Server chỉ chấp nhận dấu xem từ phía đối diện. Dấu này phản ánh tín hiệu từ giao diện, không chứng minh người dùng đã đọc nội dung.
5. Nhân viên trả phiên hoặc mất kết nối thiết bị cuối cùng thì khách nhận state với agent null. Lịch sử được giữ cho nhân viên kế tiếp. Đóng phiên hủy timer, giải phóng phòng và xóa lịch sử.

## 4. Kiểm chứng và giới hạn

Bài test dùng năm kết nối Socket.IO thật trên loopback. Đo từ trước lúc gửi đến khi cả ba socket trong phòng nhận dữ liệu, yêu cầu dưới 1.000 ms mỗi chiều. Log ghi mốc UTC, kiểm tra thêm thời gian tắt chỉ báo kể từ lần gõ cuối. Đây là thời gian truyền tới client trên máy cục bộ, chưa tính thời gian trình duyệt vẽ giao diện.

Dữ liệu nằm trong RAM của một tiến trình. Khởi động lại server sẽ mất phiên. Các tài khoản mẫu phục vụ thực hành, chưa có đăng nhập thật. Cần thay bằng danh tính đã xác thực và bổ sung lưu trữ trước khi triển khai thực tế.
