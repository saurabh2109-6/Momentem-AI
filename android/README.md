# Momentum Android App

Android application wrapping the live Momentum platform (`https://momentem-ai-frontend.vercel.app`) with full feature parity and native Android integrations:

- **100% same UI & features**: Auth/OTP, Dashboard, Calendar & Habits, StudyMate AI Solo Practice, 1v1 Quiz Battles, Telegram-inspired Messages (replies, reactions, edit, pin, files, voice notes, view-once photos), Friends, Analytics, AI Tutor with Image OCR, Profile, and Settings.
- **Soft Midnight Indigo + Arctic Blue** system theme (`#0F141E` / `#7C9BFF` / `#A8D8E8`, zero-purple).
- **Native Splash Screen & Adaptive Launcher Icon** matching Momentum's metallic `M` emblem.
- **Runtime WebRTC Permissions**: Camera & microphone prompts handled natively for audio/video calls and voice notes.
- **File Picker & Camera Capture**: Upload gallery images, take photos directly for AI Tutor OCR / chat, and attach PDF/TXT/DOC documents.
- **Safe Insets & Keyboard Resize**: Edge-to-edge dark status/nav bars with `adjustResize` so chat/AI composers stay visible above the Android keyboard.
- **Native Floating Study Timer Overlay Service** (`SYSTEM_ALERT_WINDOW`): Floats a draggable Study Timer pill *over other Android apps* with live ticking clock and Pause/Resume sync back into Momentum.
- **Native Local Notifications** (`momentum_alerts` high-importance channel).

## Build APK Locally

```powershell
cd android
.\gradlew.bat assembleDebug
```

Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.
Transfer to your Android phone, tap the APK, and allow **Install unknown apps** if prompted.

## Release Signing

Generate your own keystore (never commit it) and add signing config inside `app/build.gradle.kts` when publishing to Google Play or sharing signed builds.
