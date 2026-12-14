# Nagomi — Ứng dụng trò chuyện cộng đồng đa nền tảng

Nagomi kết hợp nhắn tin riêng, trò chuyện theo máy chủ/kênh, gọi thoại/video và nghe nhạc chung. Ứng dụng sử dụng **React Native/Expo** cho frontend, **Java/Spring Boot** cho backend và **Cloud Firestore** để lưu dữ liệu nghiệp vụ.

Đây là bài tập lớn học phần **Phát triển ứng dụng di động đa nền tảng (5)**, lớp **23JIT**, nhóm **6**, dưới sự hướng dẫn của **ThS. Ngô Lê Quân**.

| Thành viên | MSSV | Vai trò trong nhóm |
| --- | --- | --- |
| Hùng Vũ Long | 23IT142 | Nhóm trưởng |
| Nguyễn Đỗ Thành Nam | 23IT176 | Thành viên |

## 1. Tính năng — Features

### Người dùng

- Đăng ký, đăng nhập, đăng xuất và duy trì phiên bằng JWT.
- Đăng nhập web bằng QR được điện thoại đã đăng nhập duyệt hoặc từ chối.
- Xem/chỉnh sửa hồ sơ, đổi ảnh đại diện, trạng thái và mật khẩu.
- Tìm bạn bằng tên hoặc link; gửi, chấp nhận, hủy lời mời và hủy kết bạn.

### Tin nhắn

- Chat riêng và chat trong kênh qua REST kết hợp sự kiện STOMP.
- Gửi văn bản, hình ảnh, tệp và tin nhắn thoại.
- Trả lời, chuyển tiếp, sửa/xóa tin của mình, reaction và ghim/bỏ ghim.
- Lịch sử có phân trang; tìm kiếm phía backend, lọc tin và mở ngữ cảnh quanh kết quả.
- Gợi ý `@mention` theo ID thành viên; thông báo cho người được nhắc.
- Hộp thư tổng hợp, số tin chưa đọc và số lượt nhắc tên theo cuộc trò chuyện/kênh.
- Menu chuột phải trên web có reaction nhanh, icon, phím tắt và tự tránh mép màn hình.

### Máy chủ, quản trị và media

- Tạo, tham gia, rời và quản lý máy chủ; tổ chức kênh văn bản/kênh thoại.
- Vai trò `OWNER`, `ADMIN`, `MEMBER`; quản lý thành viên và quyền tạo link mời theo quyền.
- Kênh thoại nhóm, micro/camera, loa và chia sẻ màn hình trên nền tảng được hỗ trợ.
- Gọi riêng thoại/video với yêu cầu, chấp nhận, từ chối và kết thúc cuộc gọi.

### Nghe nhạc chung

- Tải MP3 hoặc thêm link âm thanh HTTP/HTTPS trực tiếp vào thư viện của kênh.
- Phát/tạm dừng, tua, bài trước/sau, sắp xếp hàng đợi và xáo trộn.
- Lặp một bài, lặp danh sách và chế độ chỉ DJ điều khiển.
- Backend quản lý trạng thái, phiên bản lệnh và thời gian; client hiệu chỉnh tiến độ theo snapshot.
- Âm lượng và nút tắt tiếng nhạc tác động riêng trên thiết bị của người nghe.

### Giao diện minh họa

Ảnh web dưới đây được chụp trong môi trường kiểm thử với dữ liệu mô phỏng:

![Giao diện chat Nagomi trên web](docs/images/nagomi-web.png)

<details>
<summary>Menu chuột phải của tin nhắn</summary>

<img src="docs/images/message-context-menu.png" alt="Menu tin nhắn gồm reaction, trả lời, chỉnh sửa, ghim, chuyển tiếp, sao chép và xóa" width="256">

</details>

## 2. Công nghệ — Technology Stack

Phiên bản dưới đây lấy từ cấu hình dự án, không phải danh sách phiên bản mới nhất của các thư viện.

| Thành phần | Công nghệ/thư viện chính |
| --- | --- |
| Frontend | React **19.3.0**, React Native **0.88.1**, Expo **~58.0.23**, JavaScript/JSX |
| Điều hướng | React Navigation native stack, khai báo trong `AppNavigator.js` |
| Giao diện | React Native Web, Expo Vector Icons, Lucide, Safe Area Context |
| Phiên và HTTP | AsyncStorage, Axios |
| Camera, ảnh và tệp | Expo Camera, Image Picker, Document Picker, Clipboard |
| Âm thanh | Expo Audio, React Native InCall Manager |
| Thời gian thực | WebSocket, STOMP, SockJS |
| Gọi và chia sẻ | `react-native-webrtc`, WebRTC trình duyệt, plugin native của dự án |
| Backend | Java **21**, Spring Boot **4.0.0**, Spring Web, Spring WebSocket, Lombok |
| Cơ sở dữ liệu | Cloud Firestore, Firebase Admin SDK **9.11.0** |
| Xác thực | JWT của backend; BCrypt băm mật khẩu |
| Kiểm thử | JUnit, Mockito, Spring MockMvc, Node Test Runner, Chrome/Edge headless |
| Đóng gói Android | Expo development build, EAS Build |

## 3. Cấu trúc mã nguồn

```text
Nagomi/
├── Backend/
│   ├── src/main/java/com/example/Nagomi/
│   │   ├── config/            # Firebase, CORS, WebSocket
│   │   ├── controller/        # REST và STOMP
│   │   ├── service/           # Chat, hộp thư, thoại, nhạc, QR
│   │   ├── repository/        # Truy cập Firestore
│   │   └── model/             # Mô hình dữ liệu
│   ├── src/test/              # Kiểm thử backend
│   ├── firestore.indexes.json
│   └── firebase.json
├── Frontend/
│   ├── src/screens/           # Đăng nhập, Main, Chat, VoiceChannel, VideoCall...
│   ├── src/components/        # Menu, tìm kiếm, hộp thư, hồ sơ...
│   ├── src/hooks/             # Lịch sử và hộp thư chat
│   ├── src/services/          # Các lời gọi API
│   ├── src/utils/             # Địa chỉ server, xử lý chat và đồng bộ nhạc
│   ├── plugins/               # Tích hợp native cho media/chia sẻ
│   ├── scripts/               # Kiểm thử và công cụ frontend
│   └── eas.json
├── docs/                     # Ảnh minh họa và Postman collection
├── reports/                  # Báo cáo, bảng phân công và sơ đồ
└── README.md
```

Tệp người dùng tải lên được lưu trong `Backend/uploads/` khi chạy backend từ thư mục `Backend`.

Lấy mã nguồn trước khi thực hiện các bước cài đặt:

```powershell
git clone https://github.com/nguyendothanhnam/Nagomi.git
cd Nagomi
```

## 4. Chạy thử ứng dụng — Testing Instructions

### Android

**[Tải APK development Nagomi trực tiếp trên điện thoại](https://expo.dev/artifacts/eas/bZEM9xBIVnOHNxK2v_iLUcd3abBjrnItyzqIvITK8Sk.apk)**

Hoặc quét mã này để mở cùng liên kết tải APK:

<img src="docs/images/nagomi-apk-qr.png" alt="QR liên kết tải APK development Nagomi" width="240">

1. Cài APK development trên điện thoại Android.
2. Chạy backend và Metro theo mục 5–6; máy tính và điện thoại cần truy cập được nhau qua mạng.
3. Mở ứng dụng **Nagomi**, kết nối tới development server của dự án.
4. Cấp quyền micro/camera khi thực hiện cuộc gọi hoặc tham gia phòng thoại.

**APK này cần Metro và backend đang chạy; đây chưa phải bản phát hành độc lập có backend công khai.**

Expo Go chỉ phù hợp với các phần sử dụng module sẵn có. Để thử đầy đủ WebRTC và chia sẻ native, dùng development build. Sau khi nâng cấp Expo/React Native hoặc thêm module native, cần build và cài lại APK; thay đổi JavaScript thông thường chỉ cần reload ứng dụng từ Metro.

### Web

Sau khi Metro chạy, nhấn `w` để mở web hoặc dùng `npm run web`. Trên máy tính, mở `http://localhost:8081` và cho phép micro/camera.

Để thử web với điện thoại, dùng hai tài khoản khác nhau. Web dùng camera của trình duyệt, điện thoại dùng app Nagomi development build. Camera/micro trên web cần `localhost` hoặc HTTPS; địa chỉ LAN dạng HTTP thường không cung cấp secure context. Nếu trình duyệt chặn tự phát âm thanh, bấm nút cho phép nghe trong giao diện cuộc gọi.

### iOS

Mã nguồn có cấu hình iOS và plugin media tương ứng, nhưng chưa có IPA hoặc kết quả kiểm thử iPhone đầy đủ được bàn giao. Để tự build tại chỗ cần macOS/Xcode và các phụ thuộc native; trong `Frontend` chạy:

```bash
npm ci
npm run ios
```

Để thử WebRTC trên iOS cũng cần development build chứa các module native, không chỉ Expo Go.

## 5. Cấu hình backend — Backend Setup

### Yêu cầu môi trường

- JDK **21**; `JAVA_HOME` trỏ tới JDK đang sử dụng.
- Maven Wrapper có sẵn trong `Backend`; lần chạy đầu có thể cần mạng để tải Maven và dependency.
- Firebase project có Firestore database và credentials backend được cấp quyền truy cập dữ liệu.
- Node.js **22.x từ 22.13.0** hoặc **24.x từ 24.3.0**, cùng npm, cho frontend hiện tại.

### Biến môi trường và cấu hình

| Tên | Mục đích | Cách sử dụng |
| --- | --- | --- |
| `JAVA_HOME` | JDK dùng để chạy Maven/Java | Trỏ tới thư mục JDK 21 |
| `GOOGLE_APPLICATION_CREDENTIALS` | Tệp credentials cho Google Application Default Credentials | Đường dẫn tới JSON được cấp quyền; có thể bỏ nếu môi trường đã có ADC hợp lệ |
| `FIREBASE_PROJECT_ID` | Ghi đè `firebase.project-id` | Mặc định trong `application.properties` là `nagomi-3b46f`; đổi khi dùng project khác |
| `SERVER_PORT` | Ghi đè cổng Spring Boot | Mặc định `8080`; nếu đổi phải đồng bộ cổng ở frontend |
| `EXPO_PUBLIC_TURN_URL` | Máy chủ TURN tùy chọn trong luồng gọi riêng | Frontend; cần một dịch vụ TURN đang hoạt động |
| `EXPO_PUBLIC_TURN_USERNAME` | Tên truy cập TURN | Dùng cùng `EXPO_PUBLIC_TURN_URL` |
| `EXPO_PUBLIC_TURN_CREDENTIAL` | Thông tin xác thực TURN | Dùng cùng `EXPO_PUBLIC_TURN_URL` |

Các biến TURN hiện được đọc trong `VideoCallScreen.js`; không mặc định coi phòng thoại nhóm đã có relay TURN. Các biến `EXPO_PUBLIC_*` được đưa vào mã client, không dùng để lưu khóa quản trị dịch vụ.

Ví dụ PowerShell, thay đường dẫn bằng tệp credentials của bạn và giữ tệp đó ngoài kho mã nguồn:

```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21"
$env:GOOGLE_APPLICATION_CREDENTIALS = "C:\credentials\firebase-service-account.json"
$env:FIREBASE_PROJECT_ID = "nagomi-3b46f"
```

### Cơ sở dữ liệu

Backend truy cập Firestore thông qua Firebase Admin SDK và ADC. Dự án không yêu cầu chạy một SQL server hoặc import schema SQL để khởi động.

Các collection nghiệp vụ gồm `users`, `servers`, `server_members`, `channels`, `channel_messages`, `private_messages`, `friend_requests`, `server_invitations`, `channel_music`, `chat_inbox`, `chat_inbox_users` và bộ đếm trong `_metadata`.

Khai báo composite index nằm trong [Backend/firestore.indexes.json](Backend/firestore.indexes.json). Để triển khai, dùng tài khoản có quyền quản lý index; chạy trong thư mục `Backend`:

```powershell
npx firebase-tools login
npx firebase-tools deploy --only firestore:indexes --project nagomi-3b46f
```

Thay project ID nếu dùng Firebase project khác. Khi Firestore báo thiếu index cho lịch sử chat, backend có đọc dự phòng theo đúng cuộc trò chuyện; cần triển khai index để phân trang và đếm chưa đọc hiệu quả hơn khi dữ liệu tăng.

### Khởi động backend

Từ thư mục gốc kho mã nguồn:

```powershell
cd Backend
.\mvnw.cmd spring-boot:run
```

Trên macOS/Linux dùng `./mvnw spring-boot:run`.

Các đường dẫn mặc định:

| Dịch vụ | Địa chỉ |
| --- | --- |
| REST API | `http://localhost:8080/api` |
| SockJS/STOMP | `http://localhost:8080/ws` |
| Tệp tải lên | `http://localhost:8080/uploads/...` |

Chỉ chạy một backend trên cổng `8080`. Cấu hình Spring và giới hạn upload nằm trong [application.properties](Backend/src/main/resources/application.properties); giới hạn upload hiện khai báo **50 MB** cho một tệp và toàn bộ request.

## 6. Khởi động frontend — Starting the Frontend

### Cài dependency và chạy Metro

Trong một terminal mới tại thư mục gốc dự án:

```powershell
cd Frontend
npm ci
npm run start:dev -- --clear
```

Lệnh `start:dev` chọn development client, dùng LAN và cổng Metro `8081`. Mở dự án bằng APK Nagomi tương thích; nhấn `w` trong terminal nếu muốn mở thêm web.

### Cấu hình IP khi dùng điện thoại

Chạy `ipconfig` trên Windows để lấy IPv4 của card mạng đang dùng, rồi sửa:

```javascript
// Frontend/src/utils/constants.js
const LAN_IP_ADDRESS = '192.168.1.5'; // Thay bằng IPv4 máy backend của bạn
```

Frontend web lấy hostname từ địa chỉ trang; native dùng `LAN_IP_ADDRESS`. Cả API và WebSocket đều cần truy cập được backend. Nếu thay cổng backend, cập nhật `PORT` trong cùng file. Sau khi thay địa chỉ, reload client.

Trước khi thử cuộc gọi, có thể mở `http://<IP-máy-backend>:8080/api/channels/voice/status` trên trình duyệt điện thoại để kiểm tra khả năng kết nối. Chỉ mở cổng cần thiết trên mạng tin cậy nếu firewall đang chặn.

### Build APK development mới

Chạy trong `Frontend` khi cần cập nhật phần native:

```powershell
npx eas-cli login
npx eas-cli build --platform android --profile development
```

Profile đã khai báo trong [Frontend/eas.json](Frontend/eas.json). Cài bản APK mới từ kết quả EAS, dừng Metro cũ rồi chạy lại `npm run start:dev -- --clear`.

### Build web

```powershell
npm run build:web
npm run preview:web
```

Bản web nằm trong `Frontend/dist`; preview mặc định tại `http://127.0.0.1:4173`. API vẫn cần backend đang chạy.

## 7. Tài liệu API và Postman

Import [Nagomi.postman_collection.json](docs/Nagomi.postman_collection.json) vào Postman. Collection là các request mẫu được đối chiếu với controller hiện tại, không phải kết quả chạy API tự động.

1. Đặt `baseUrl` là `http://localhost:8080/api` hoặc `http://<IP-máy-backend>:8080/api`.
2. Điền `username`, `password` của tài khoản thử nghiệm rồi chạy request **Đăng nhập**. Collection lưu `token` và `userId` khi phản hồi hợp lệ.
3. Điền `targetId`, `channelId`, `messageId` tương ứng với dữ liệu và quyền của tài khoản.
4. Các request bảo vệ dùng `Authorization: Bearer {{token}}`.

| Phương thức | Đường dẫn sau `baseUrl` | Nội dung |
| --- | --- | --- |
| POST | `/auth/register` | Tạo tài khoản |
| POST | `/auth/login` | Đăng nhập, nhận JWT |
| GET | `/chat/{type}/{target}/messages` | Lịch sử/tìm kiếm có phân trang |
| POST | `/chat/{type}/{target}/messages` | Gửi tin nhắn |
| GET | `/chat/{type}/{target}/messages/{messageId}/context` | Ngữ cảnh quanh tin |
| PUT | `/chat/{type}/{target}/read` | Xác nhận con trỏ đã đọc |
| GET | `/chat/inbox` | Hộp thư và số chưa đọc |
| POST | `/files/upload` | Multipart form-data, trường `file` |
| GET | `/channels/{channelId}/music` | Thư viện nhạc của kênh |
| GET | `/channels/{channelId}/music/state` | Snapshot nhạc |
| POST | `/channels/{channelId}/music/control` | Điều khiển nhạc theo quyền và revision |

`type` nhận `PRIVATE` hoặc `CHANNEL`. Trong chat riêng, `target` là ID người kia; trong kênh, `target` là ID kênh. Lịch sử hỗ trợ `before`, `limit`, `q`, `senderId`, `from`, `to`, `pinned`. Các API nhạc yêu cầu tư cách thành viên; lệnh điều khiển còn kiểm tra người dùng đã tham gia phòng, quyền DJ và revision.

Signaling thời gian thực dùng STOMP qua `/ws`, tiền tố gửi `/app` và các topic tương ứng. Luồng gọi riêng gửi tới `/app/call.signal`; trạng thái nhạc phát qua `/topic/music.sync.{channelId}`. Postman REST không thay thế kiểm tra WebRTC hoặc đồng bộ âm thanh giữa hai thiết bị.

## 8. Hướng dẫn sử dụng — User Manual

### Backend và dữ liệu demo

1. Cấu hình Firebase/ADC, chạy backend và xác nhận không có lỗi credentials hoặc cổng.
2. Tạo hai tài khoản qua giao diện đăng ký; không cần tài khoản hoặc mật khẩu mặc định.
3. Tạo máy chủ, kênh văn bản và kênh thoại; mời tài khoản thứ hai để có dữ liệu demo.
4. Giữ backend hoạt động trong suốt quá trình dùng app. Phiên thoại, QR và trạng thái phát nhạc hiện còn ở bộ nhớ backend.

### Frontend

1. **Đăng nhập/hồ sơ:** đăng nhập, mở hồ sơ, chỉnh sửa thông tin và ảnh; có thể mở chức năng quét QR để duyệt phiên web.
2. **Bạn bè/chat riêng:** tìm bạn hoặc nhập link, xử lý lời mời, mở cuộc trò chuyện và gửi nội dung.
3. **Máy chủ/kênh:** chọn máy chủ và kênh; chủ/quản trị viên sử dụng các thao tác được cấp quyền.
4. **Tương tác tin:** web bấm chuột phải; điện thoại nhấn giữ. Dùng reaction, trả lời, ghim, chuyển tiếp hoặc sửa/xóa tin của mình.
5. **Tìm và theo dõi tin:** mở tìm kiếm/danh sách ghim, chọn kết quả để xem ngữ cảnh; dùng hộp thư để mở đích chưa đọc và thử `@mention` trong kênh.
6. **Thoại/video:** dùng hai tài khoản trên hai client; cấp quyền micro/camera, kiểm tra hình ảnh và âm thanh ở cả hai phía rồi thử kết thúc/rời phòng.
7. **Nhạc chung:** vào cùng kênh thoại, tải MP3 hoặc thêm link audio trực tiếp; thử phát, tua, hàng đợi, lặp và DJ. Chỉnh âm lượng một máy để kiểm tra tác động riêng.
8. **Kết thúc:** dừng chia sẻ, kết thúc cuộc gọi/rời phòng và đăng xuất khi hoàn tất.

## 9. Kiểm thử và phạm vi xác nhận

### Backend

Chạy từ thư mục gốc:

```powershell
cd Backend
.\mvnw.cmd "-Dtest=*Tests,!NagomiApplicationTests" test
```

Lệnh trên chạy các test nghiệp vụ/hồi quy, không bao gồm test khởi động toàn bộ ứng dụng phụ thuộc Firebase. Kết quả ghi nhận gần nhất trong phiên phát triển ngày **14/12/2026**: **64 test đạt**.

### Frontend

Chạy trong `Frontend`:

```powershell
node --test scripts/chat-features.test.mjs scripts/chat-model.test.mjs scripts/music-sync.test.mjs scripts/private-call-native.test.cjs
```

Kết quả ghi nhận: **13 test đạt**. Phần native trong bộ này dùng mô hình API; đó không phải một lần chạy trên điện thoại thật.

Kiểm tra giao diện chat bằng Chrome/Edge và HTTP/STOMP mô phỏng:

```powershell
node node_modules/expo/bin/cli export --platform web --output-dir .chat-qa/chat-features-export
node scripts/check-chat-features.cjs
```

Kiểm tra peer WebRTC, SDP/ICE, RTP và video giải mã hai chiều trong Chrome:

```powershell
node scripts/check-private-calls.cjs
```

Script WebRTC tạo các luồng âm thanh/canvas riêng cho hai peer; kết quả không chứng minh driver camera hoặc renderer của mọi điện thoại đều hoạt động. Các script trình duyệt dùng hồ sơ kiểm thử riêng. Kết quả chi tiết/screenshot lưu trong `Frontend/.chat-qa/`, thư mục này không đưa vào Git.

## 10. Xử lý lỗi thường gặp

| Hiện tượng | Kiểm tra/xử lý |
| --- | --- |
| `Port 8080 was already in use` | Đã có tiến trình giữ cổng. Dừng đúng backend cũ hoặc đổi cổng và đồng bộ frontend; không chạy thêm server trùng cổng. |
| `AxiosError: Network Error`, socket mất kết nối | Kiểm tra backend, IP trong `constants.js`, mạng giữa hai máy, cổng và phản hồi CORS; reload sau khi đổi cấu hình. |
| Firestore yêu cầu index | Triển khai `firestore.indexes.json` bằng tài khoản đủ quyền. Cơ chế đọc dự phòng của chat không thay thế tối ưu index. |
| Lỗi runtime `EventEmitter` sau nâng SDK | Kiểm tra APK có được build lại cho SDK hiện tại không; cài development build tương thích rồi nạp lại từ Metro. |
| Web không xin được camera/micro | Mở bằng localhost hoặc HTTPS và kiểm tra quyền trong trình duyệt. |
| Chỉ thấy camera một phía | Kiểm tra video thực nhận/giải mã, log `[Gọi video]` và frame renderer; reload cả hai client rồi xác nhận trên điện thoại thật. |
| Tải MP3 nhưng không thêm được nhạc | Khởi động backend có bản sửa mã hóa URL tên tệp; tải lại file. API nhạc trả `detail` khi yêu cầu không hợp lệ. |
| Link nhạc không phát | Dùng file đã tải lên hoặc URL audio trực tiếp; link trang nghe nhạc không mặc định là nguồn audio. |
| Lỗi `401`, `403`, `409` khi điều khiển nhạc | Kiểm tra phiên đăng nhập, thành viên/phòng và quyền DJ; tải snapshot mới nếu revision đã đổi. |

## 11. Giới hạn hiện tại

- Bản sửa camera web → Android đã có kiểm thử logic và mô hình renderer; vẫn cần xác nhận đầy đủ trên thiết bị thật và nhiều điều kiện mạng.
- Chưa có xác nhận vận hành TURN cho mọi luồng; kết nối giữa các mạng/NAT có thể cần relay phù hợp.
- Trạng thái phiên nhạc/thoại/QR còn trong bộ nhớ một backend, chưa có khôi phục đầy đủ hoặc phối hợp nhiều instance.
- Tệp tải lên còn nằm trên ổ đĩa backend; chưa có quy trình lưu trữ và dọn tệp phù hợp triển khai quy mô lớn.
- Chưa có số liệu chịu tải, độ lệch âm thanh giữa loa thực hoặc E2E đầy đủ Android/iOS chạy nền.

## 12. Mã nguồn và tài liệu bàn giao

- [Kho mã nguồn Nagomi](https://github.com/nguyendothanhnam/Nagomi).
- [Báo cáo cuối kỳ theo form mới](reports/Bao_cao_cuoi_ky_Nagomi_form_moi.docx).
- [Bảng phân công nhóm](reports/Bang_phan_cong_nhom_Nagomi.docx).
- [Postman collection](docs/Nagomi.postman_collection.json).
- [Thư mục hướng dẫn/tài liệu nhóm trên Google Drive](https://drive.google.com/drive/folders/1tvjEWdJw1ALiel93VFgj2NgU1-WOb1yn?usp=drive_link).

**Video demo:** chưa có liên kết video riêng được cung cấp; nhóm bổ sung vào thư mục tài liệu trước khi nộp.
