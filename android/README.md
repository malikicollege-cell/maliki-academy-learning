# بناء نسخة Android المتصلة

المعرّف: `org.malikiacademy.learning`، الإصدار: `2.0.0-connected-internal`، versionCode=2، minSdk=26، targetSdk=36.

لا تتضمن هذه النسخة محتوى محلياً أو قاعدة طلاب منفصلة. يطلب التطبيق رابط HTTPS لخادم الحزمة عند تشغيله الأول. لا يصلح إدخال عنوان موقع HTML قديم غير مربوط بواجهات `/api`.

المتطلبات للبناء اليدوي على Windows:

- JDK 17 أو 21.
- Android SDK Platform 36 (android.jar).
- Android SDK Build Tools 36.0.0.
- bundletool الرسمي.

```powershell
./build-local.ps1 -JavaDir 'C:/path/to/jdk' -BuildToolsDir 'C:/path/to/build-tools/36.0.0' -PlatformJar 'C:/path/to/platforms/android-36/android.jar' -BundletoolJar 'C:/path/to/bundletool.jar'
```

المخرج `build/academy-connected-unsigned.aab` غير موقّع. وقّعه بمفتاح الرفع الخاص بك، خارج المستودع. حزم AAB وAPK الموقّعة المسلّمة للمستخدم محفوظة ضمن ملفات تسليم المحادثة، ولا تحتاج نشرها أو نشر المفتاح في هذا المصدر.

يمكن تثبيت الإصدار المتصل فوق الإصدار التجريبي السابق لأن المعرّف ومفتاح التوقيع متطابقان. بيانات النسخة المحلية القديمة لا تنتقل تلقائياً إلى الخادم، ولا يُعاد اعتماد درجات أو شهادات محلية في القاعدة الجديدة.

لم تُجرّب هذه النسخة على جهاز Android فعلي بعد. يلزم اختبار تسجيل الدخول ورفع الصور والمرجع وحفظ PDF والتنقل والعودة قبل توزيعها على المختبرين.
