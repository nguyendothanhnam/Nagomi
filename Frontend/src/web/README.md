# Chat web · Onyx / Ash

Giao diện React DOM dành riêng cho web, dùng Tailwind CSS 4 và Lucide React. Expo tiếp tục dùng `ChatScreen.js` cho Android/iOS và tự chọn `ChatScreen.web.js` cho web.

## Chạy

```powershell
cd Frontend
npm install
npm run web
```

Mở địa chỉ Expo hiển thị. Thêm `?demo=1` để thử giao diện bằng bốn cuộc trò chuyện mẫu, không cần backend, ví dụ `http://localhost:8081/?demo=1`. Trang không có tham số này giữ luồng đăng nhập hiện tại. Sau khi đăng nhập, mở một cuộc trò chuyện để dùng giao diện mới với API/WebSocket của dự án.

```powershell
npm run build:web
npm run preview:web
```

Bản dựng được xuất vào `Frontend/dist`. Preview mặc định: `http://127.0.0.1:4173/?demo=1`.

## Sửa giao diện

- `DiscordChat.jsx`: bố cục và các tương tác giao diện.
- `chat.css`: các token màu, responsive và hiệu ứng. Chạy `npm run css:watch` trong terminal riêng khi sửa CSS; các lệnh `web` và `build:web` tự biên dịch CSS trước khi chạy.
- `chat.generated.css`: CSS đã biên dịch, được giữ trong mã nguồn để các lệnh Expo hiện có vẫn chạy được.
- `useChatWorkspace.js`: API/WebSocket thật và dữ liệu mẫu tách biệt. Tự động trả lời và cuộc gọi mô phỏng chỉ xuất hiện trong chế độ demo.
- `chatModel.js`: dữ liệu mẫu, gom nhóm, reaction và xử lý sự kiện tin nhắn.

Ảnh nền và ghi chú được lưu riêng theo tài khoản và mã kênh/cuộc trò chuyện trong trình duyệt. Tin nhắn demo chỉ nằm trong bộ nhớ và được khởi tạo lại khi tải trang. Bản mobile giữ bộ lưu ảnh nền đã có.

Backend hiện hỗ trợ gọi video riêng và kênh thoại; nút gọi thoại riêng hiển thị hướng dẫn vào kênh thoại. Backend chưa có giới thiệu và ngày gia nhập trong hồ sơ thật nên giao diện hiển thị thông tin dự phòng. Cuộc gọi trong demo không xin quyền micro/camera.

## Kiểm tra

```powershell
node --test scripts/chat-model.test.mjs
```

`scripts/check-chat-web.cjs` kiểm tra tích hợp trên Chrome cục bộ: cần chạy `preview:web` và Chrome với cổng DevTools `9223` bằng một hồ sơ tạm riêng. Script dùng WebSocket tích hợp của Node 22+ và không cần cài thư viện trình duyệt. Ảnh chụp kiểm tra nằm trong `.chat-qa/`, không được theo dõi bởi Git.
