// The player's words in the languages added since 0.2.211. To keep published
// courses small, each language is one text with its labels in the order of
// LABELS_EN, split by "|". tests/player-labels.test.ts checks that none is
// missing and that every {slot} is there.

export const ZH_TW = `下一步|上一步|提交|完成|請先完成此投影片再繼續|
課程選單|內容|搜尋|搜尋課程|沒有符合的投影片|1 張符合的投影片|{n} 張符合的投影片|顯示導覽|隱藏導覽|
{name},第 {n} 張投影片,共 {total} 張|第 {n} 張投影片,共 {total} 張|{n} / {total}|文字稿|備註|資源|詞彙表|關閉|語言|此投影片沒有備註。|此投影片沒有字幕。|
播放|暫停|重播|移動投影片時間軸|{t} 秒,共 {d} 秒|顯示字幕|隱藏字幕|
無障礙設定|鍵盤快速鍵|減少動態效果|放大字幕|文字大小|加大文字間距|背景音訊|靜音|取消靜音|音量|播放速度|全螢幕|結束全螢幕|
課程控制項|課程已結束|您已完成課程|您已離開課程|您的分數:{score}%|您的進度已儲存。您可以關閉此視窗。|歡迎回來|要從上次離開的地方繼續嗎?|繼續|重新開始|此投影片是為寬螢幕設計的。|請將手機轉為橫向|,或用雙指縮放。|關閉提示|
正確答案|不是正確答案|放置正確|放置不正確|請先點選您的答案。|請先選擇答案。|請先將項目拖曳到目標上。|請先輸入答案。|
{title} 結果|問題|結果|正確|不正確|未作答|沒有問題。|分數:{score}|尚未評分|(及格分數 {pass}%)|及格。|不及格。|{earned} / {max} 分|剩餘時間:{time}|已用時間:{time}|時間到。|剩下一分鐘。`;

export const VI = `Tiếp theo|Quay lại|Gửi|Hoàn tất|Hoàn thành trang này để tiếp tục|
Menu khóa học|Nội dung|Tìm kiếm|Tìm trong khóa học|Không có trang nào phù hợp|1 trang phù hợp|{n} trang phù hợp|Hiện điều hướng|Ẩn điều hướng|
{name}, trang {n} trên {total}|Trang {n} trên {total}|{n} trên {total}|Bản chép lời|Ghi chú|Tài nguyên|Bảng thuật ngữ|Đóng|Ngôn ngữ|Trang này không có ghi chú.|Trang này không có phụ đề.|
Phát|Tạm dừng|Phát lại|Di chuyển trên dòng thời gian của trang|{t} trên {d} giây|Hiện phụ đề|Ẩn phụ đề|
Cài đặt trợ năng|Phím tắt|Giảm chuyển động|Phụ đề lớn hơn|Cỡ chữ|Giãn chữ rộng hơn|Âm thanh nền|Tắt tiếng|Bật tiếng|Âm lượng|Tốc độ phát|Toàn màn hình|Thoát toàn màn hình|
Điều khiển khóa học|Khóa học đã kết thúc|Bạn đã hoàn thành khóa học|Bạn đã thoát khóa học|Điểm của bạn: {score}%|Tiến độ của bạn đã được lưu. Bạn có thể đóng cửa sổ này.|Chào mừng bạn trở lại|Bạn có muốn tiếp tục từ chỗ đã dừng không?|Tiếp tục|Bắt đầu lại|Trang này được thiết kế cho màn hình rộng.|Xoay ngang điện thoại|, hoặc chụm ngón tay để thu phóng.|Bỏ qua|
Câu trả lời đúng|Không phải câu trả lời đúng|Đặt đúng chỗ|Đặt sai chỗ|Hãy bấm vào câu trả lời trước.|Hãy chọn một câu trả lời trước.|Hãy kéo một mục vào đích trước.|Hãy nhập câu trả lời trước.|
Kết quả {title}|Câu hỏi|Kết quả|Đúng|Sai|Chưa trả lời|Không có câu hỏi.|Điểm: {score}|chưa chấm điểm|(điểm đạt {pass}%)|Đạt.|Không đạt.|{earned} trên {max} điểm|Thời gian còn lại: {time}|Thời gian đã dùng: {time}|Hết giờ.|Còn một phút.`;

export const HI = `आगे|पीछे|सबमिट करें|समाप्त करें|जारी रखने के लिए यह स्लाइड पूरी करें|
कोर्स मेनू|विषय-सूची|खोजें|कोर्स में खोजें|कोई स्लाइड नहीं मिली|1 स्लाइड मिली|{n} स्लाइडें मिलीं|नेविगेशन दिखाएँ|नेविगेशन छिपाएँ|
{name}, {total} में से स्लाइड {n}|{total} में से स्लाइड {n}|{total} में से {n}|प्रतिलेख|नोट्स|संसाधन|शब्दावली|बंद करें|भाषा|इस स्लाइड में कोई नोट नहीं है।|इस स्लाइड में कोई कैप्शन नहीं है।|
चलाएँ|रोकें|फिर से चलाएँ|स्लाइड की टाइमलाइन पर जाएँ|{d} में से {t} सेकंड|कैप्शन दिखाएँ|कैप्शन छिपाएँ|
सुलभता सेटिंग|कीबोर्ड शॉर्टकट|गति कम करें|बड़े कैप्शन|टेक्स्ट का आकार|टेक्स्ट में ज़्यादा जगह|पृष्ठभूमि ऑडियो|आवाज़ बंद करें|आवाज़ चालू करें|आवाज़ का स्तर|चलाने की गति|पूर्ण स्क्रीन|पूर्ण स्क्रीन से बाहर निकलें|
कोर्स नियंत्रण|कोर्स समाप्त|आपने कोर्स पूरा कर लिया है|आप कोर्स से बाहर निकल गए हैं|आपका स्कोर: {score}%|आपकी प्रगति सहेज ली गई है। आप यह विंडो बंद कर सकते हैं।|वापसी पर स्वागत है|क्या आप वहीं से जारी रखना चाहते हैं जहाँ आपने छोड़ा था?|जारी रखें|फिर से शुरू करें|यह स्लाइड चौड़ी स्क्रीन के लिए बनाई गई है।|अपना फ़ोन आड़ा करें|, या ज़ूम करने के लिए दो उँगलियों का उपयोग करें।|हटाएँ|
सही उत्तर|सही उत्तर नहीं|सही जगह रखा गया|सही जगह नहीं रखा गया|पहले अपने उत्तर पर क्लिक करें।|पहले कोई उत्तर चुनें।|पहले किसी आइटम को लक्ष्य पर खींचें।|पहले उत्तर लिखें।|
{title} के परिणाम|प्रश्न|परिणाम|सही|गलत|उत्तर नहीं दिया|कोई प्रश्न नहीं।|स्कोर: {score}|अभी स्कोर नहीं मिला|(उत्तीर्ण अंक {pass}%)|उत्तीर्ण।|अनुत्तीर्ण।|{max} में से {earned} अंक|शेष समय: {time}|लगा समय: {time}|समय समाप्त।|एक मिनट बाकी है।`;

export const ID = `Berikutnya|Kembali|Kirim|Selesai|Selesaikan slide ini untuk melanjutkan|
Menu kursus|Isi|Cari|Cari di kursus|Tidak ada slide yang cocok|1 slide cocok|{n} slide cocok|Tampilkan navigasi|Sembunyikan navigasi|
{name}, slide {n} dari {total}|Slide {n} dari {total}|{n} dari {total}|Transkrip|Catatan|Sumber daya|Glosarium|Tutup|Bahasa|Slide ini tidak memiliki catatan.|Slide ini tidak memiliki teks film.|
Putar|Jeda|Putar ulang|Pindah posisi pada linimasa slide|{t} dari {d} detik|Tampilkan teks film|Sembunyikan teks film|
Pengaturan aksesibilitas|Pintasan keyboard|Kurangi gerakan|Teks film lebih besar|Ukuran teks|Jarak teks lebih lebar|Audio latar|Bisukan|Bunyikan|Volume|Kecepatan putar|Layar penuh|Keluar dari layar penuh|
Kontrol kursus|Kursus berakhir|Anda telah menyelesaikan kursus|Anda telah keluar dari kursus|Skor Anda: {score}%|Kemajuan Anda telah disimpan. Anda dapat menutup jendela ini.|Selamat datang kembali|Ingin melanjutkan dari posisi terakhir?|Lanjutkan|Mulai dari awal|Slide ini dirancang untuk layar lebar.|Putar ponsel Anda ke samping|, atau cubit untuk memperbesar.|Tutup pesan|
Jawaban benar|Bukan jawaban benar|Ditempatkan dengan benar|Tidak ditempatkan dengan benar|Klik jawaban Anda terlebih dahulu.|Pilih jawaban terlebih dahulu.|Seret item ke target terlebih dahulu.|Ketik jawaban terlebih dahulu.|
Hasil {title}|Pertanyaan|Hasil|Benar|Salah|Tidak dijawab|Tidak ada pertanyaan.|Skor: {score}|belum dinilai|(nilai kelulusan {pass}%)|Lulus.|Tidak lulus.|{earned} dari {max} poin|Sisa waktu: {time}|Waktu terpakai: {time}|Waktu habis.|Tersisa satu menit.`;

export const TH = `ถัดไป|ย้อนกลับ|ส่ง|เสร็จสิ้น|ทำสไลด์นี้ให้เสร็จเพื่อไปต่อ|
เมนูหลักสูตร|เนื้อหา|ค้นหา|ค้นหาในหลักสูตร|ไม่พบสไลด์ที่ตรงกัน|พบ 1 สไลด์|พบ {n} สไลด์|แสดงการนำทาง|ซ่อนการนำทาง|
{name} สไลด์ที่ {n} จาก {total}|สไลด์ที่ {n} จาก {total}|{n} จาก {total}|บทถอดเสียง|บันทึก|แหล่งข้อมูล|อภิธานศัพท์|ปิด|ภาษา|สไลด์นี้ไม่มีบันทึก|สไลด์นี้ไม่มีคำบรรยาย|
เล่น|หยุดชั่วคราว|เล่นซ้ำ|เลื่อนไทม์ไลน์ของสไลด์|{t} จาก {d} วินาที|แสดงคำบรรยาย|ซ่อนคำบรรยาย|
การตั้งค่าการช่วยการเข้าถึง|แป้นพิมพ์ลัด|ลดการเคลื่อนไหว|คำบรรยายขนาดใหญ่|ขนาดข้อความ|เพิ่มระยะห่างข้อความ|เสียงพื้นหลัง|ปิดเสียง|เปิดเสียง|ระดับเสียง|ความเร็วในการเล่น|เต็มหน้าจอ|ออกจากเต็มหน้าจอ|
ตัวควบคุมหลักสูตร|จบหลักสูตรแล้ว|คุณเรียนจบหลักสูตรแล้ว|คุณออกจากหลักสูตรแล้ว|คะแนนของคุณ: {score}%|บันทึกความคืบหน้าของคุณแล้ว คุณปิดหน้าต่างนี้ได้|ยินดีต้อนรับกลับ|ต้องการเรียนต่อจากจุดที่ค้างไว้หรือไม่|เรียนต่อ|เริ่มใหม่|สไลด์นี้ออกแบบมาสำหรับหน้าจอกว้าง|หมุนโทรศัพท์เป็นแนวนอน| หรือใช้สองนิ้วเพื่อซูม|ปิดข้อความ|
คำตอบที่ถูกต้อง|ไม่ใช่คำตอบที่ถูกต้อง|วางถูกตำแหน่ง|วางไม่ถูกตำแหน่ง|คลิกคำตอบของคุณก่อน|เลือกคำตอบก่อน|ลากรายการไปยังเป้าหมายก่อน|พิมพ์คำตอบก่อน|
ผลลัพธ์ของ {title}|คำถาม|ผลลัพธ์|ถูกต้อง|ไม่ถูกต้อง|ไม่ได้ตอบ|ไม่มีคำถาม|คะแนน: {score}|ยังไม่มีคะแนน|(เกณฑ์ผ่าน {pass}%)|ผ่าน|ไม่ผ่าน|{earned} จาก {max} คะแนน|เวลาที่เหลือ: {time}|เวลาที่ใช้: {time}|หมดเวลา|เหลืออีกหนึ่งนาที`;

export const UK = `Далі|Назад|Надіслати|Завершити|Завершіть цей слайд, щоб продовжити|
Меню курсу|Зміст|Пошук|Пошук у курсі|Немає відповідних слайдів|Знайдено 1 слайд|Знайдено слайдів: {n}|Показати навігацію|Сховати навігацію|
{name}, слайд {n} із {total}|Слайд {n} із {total}|{n} із {total}|Стенограма|Нотатки|Ресурси|Глосарій|Закрити|Мова|Цей слайд не має нотаток.|Цей слайд не має субтитрів.|
Відтворити|Пауза|Відтворити знову|Перемотати слайд|{t} із {d} секунд|Показати субтитри|Сховати субтитри|
Налаштування доступності|Комбінації клавіш|Зменшити рух|Більші субтитри|Розмір тексту|Більші відступи в тексті|Фонове аудіо|Вимкнути звук|Увімкнути звук|Гучність|Швидкість відтворення|Повний екран|Вийти з повного екрана|
Керування курсом|Курс завершено|Ви завершили курс|Ви вийшли з курсу|Ваш результат: {score}%|Ваш прогрес збережено. Це вікно можна закрити.|З поверненням|Продовжити з того місця, де ви зупинилися?|Продовжити|Почати спочатку|Цей слайд створено для широкого екрана.|Поверніть телефон горизонтально| або зведіть пальці, щоб змінити масштаб.|Приховати|
Правильна відповідь|Неправильна відповідь|Розміщено правильно|Розміщено неправильно|Спочатку натисніть на свою відповідь.|Спочатку виберіть відповідь.|Спочатку перетягніть елемент на ціль.|Спочатку введіть відповідь.|
Результати: {title}|Запитання|Результат|Правильно|Неправильно|Без відповіді|Немає запитань.|Результат: {score}|ще не оцінено|(прохідний бал {pass}%)|Складено.|Не складено.|{earned} із {max} балів|Залишилося часу: {time}|Використано часу: {time}|Час вийшов.|Залишилася одна хвилина.`;

export const CS = `Další|Zpět|Odeslat|Dokončit|Pro pokračování dokončete tento snímek|
Nabídka kurzu|Obsah|Hledat|Hledat v kurzu|Žádné odpovídající snímky|1 odpovídající snímek|Odpovídající snímky: {n}|Zobrazit navigaci|Skrýt navigaci|
{name}, snímek {n} z {total}|Snímek {n} z {total}|{n} z {total}|Přepis|Poznámky|Zdroje|Slovníček|Zavřít|Jazyk|Tento snímek nemá poznámky.|Tento snímek nemá titulky.|
Přehrát|Pozastavit|Přehrát znovu|Posunout časovou osu snímku|{t} z {d} sekund|Zobrazit titulky|Skrýt titulky|
Nastavení přístupnosti|Klávesové zkratky|Omezit pohyb|Větší titulky|Velikost textu|Větší mezery v textu|Zvuk na pozadí|Ztlumit|Zrušit ztlumení|Hlasitost|Rychlost přehrávání|Celá obrazovka|Ukončit režim celé obrazovky|
Ovládání kurzu|Kurz skončil|Dokončili jste kurz|Opustili jste kurz|Vaše skóre: {score} %|Váš postup byl uložen. Toto okno můžete zavřít.|Vítejte zpět|Chcete pokračovat tam, kde jste skončili?|Pokračovat|Začít znovu|Tento snímek je navržen pro širokou obrazovku.|Otočte telefon na šířku| nebo obraz přibližte dvěma prsty.|Zavřít upozornění|
Správná odpověď|Nesprávná odpověď|Umístěno správně|Umístěno nesprávně|Nejprve klikněte na svou odpověď.|Nejprve vyberte odpověď.|Nejprve přetáhněte položku na cíl.|Nejprve napište odpověď.|
Výsledky: {title}|Otázka|Výsledek|Správně|Nesprávně|Nezodpovězeno|Žádné otázky.|Skóre: {score}|zatím nehodnoceno|(hranice úspěšnosti {pass} %)|Splněno.|Nesplněno.|{earned} z {max} bodů|Zbývající čas: {time}|Využitý čas: {time}|Čas vypršel.|Zbývá jedna minuta.`;

export const DA = `Næste|Tilbage|Send|Afslut|Gør dette slide færdigt for at fortsætte|
Kursusmenu|Indhold|Søg|Søg i kurset|Ingen slides matcher|1 slide matcher|{n} slides matcher|Vis navigation|Skjul navigation|
{name}, slide {n} af {total}|Slide {n} af {total}|{n} af {total}|Udskrift|Noter|Ressourcer|Ordliste|Luk|Sprog|Dette slide har ingen noter.|Dette slide har ingen undertekster.|
Afspil|Pause|Afspil igen|Spol i slidets tidslinje|{t} af {d} sekunder|Vis undertekster|Skjul undertekster|
Indstillinger for tilgængelighed|Tastaturgenveje|Reducer bevægelse|Større undertekster|Tekststørrelse|Mere luft i teksten|Baggrundslyd|Slå lyden fra|Slå lyden til|Lydstyrke|Afspilningshastighed|Fuld skærm|Afslut fuld skærm|
Kursusknapper|Kurset er slut|Du har gennemført kurset|Du har forladt kurset|Din score: {score} %|Dine fremskridt er gemt. Du kan lukke dette vindue.|Velkommen tilbage|Vil du fortsætte, hvor du slap?|Fortsæt|Start forfra|Dette slide er lavet til en bred skærm.|Vend telefonen på siden|, eller knib for at zoome.|Luk beskeden|
Rigtigt svar|Ikke et rigtigt svar|Placeret rigtigt|Ikke placeret rigtigt|Klik på dit svar først.|Vælg et svar først.|Træk et element hen på et mål først.|Skriv et svar først.|
Resultater for {title}|Spørgsmål|Resultat|Rigtigt|Forkert|Ikke besvaret|Ingen spørgsmål.|Score: {score}|endnu ikke bedømt|(beståelsesgrænse {pass} %)|Bestået.|Ikke bestået.|{earned} af {max} point|Resterende tid: {time}|Brugt tid: {time}|Tiden er gået.|Et minut tilbage.`;

export const FI = `Seuraava|Takaisin|Lähetä|Lopeta|Tee tämä dia loppuun, niin voit jatkaa|
Kurssin valikko|Sisältö|Haku|Hae kurssista|Ei vastaavia dioja|1 vastaava dia|{n} vastaavaa diaa|Näytä valikko|Piilota valikko|
{name}, dia {n}/{total}|Dia {n}/{total}|{n}/{total}|Tekstivastine|Muistiinpanot|Aineistot|Sanasto|Sulje|Kieli|Tässä diassa ei ole muistiinpanoja.|Tässä diassa ei ole tekstitystä.|
Toista|Tauko|Toista uudelleen|Siirry dian aikajanalla|{t}/{d} sekuntia|Näytä tekstitys|Piilota tekstitys|
Esteettömyysasetukset|Pikanäppäimet|Vähennä liikettä|Suurempi tekstitys|Tekstin koko|Väljempi teksti|Taustaääni|Mykistä|Poista mykistys|Äänenvoimakkuus|Toistonopeus|Koko näyttö|Poistu koko näytöstä|
Kurssin ohjaimet|Kurssi päättyi|Olet suorittanut kurssin|Olet poistunut kurssista|Tuloksesi: {score} %|Edistymisesi on tallennettu. Voit sulkea tämän ikkunan.|Tervetuloa takaisin|Haluatko jatkaa siitä, mihin jäit?|Jatka|Aloita alusta|Tämä dia on tehty leveälle näytölle.|Käännä puhelin vaaka-asentoon| tai zoomaa nipistämällä.|Sulje ilmoitus|
Oikea vastaus|Ei oikea vastaus|Sijoitettu oikein|Ei sijoitettu oikein|Napsauta ensin vastaustasi.|Valitse ensin vastaus.|Vedä ensin kohde paikalleen.|Kirjoita ensin vastaus.|
Tulokset: {title}|Kysymys|Tulos|Oikein|Väärin|Ei vastattu|Ei kysymyksiä.|Pisteet: {score}|ei vielä pisteytetty|(hyväksymisraja {pass} %)|Hyväksytty.|Ei hyväksytty.|{earned}/{max} pistettä|Aikaa jäljellä: {time}|Käytetty aika: {time}|Aika loppui.|Minuutti jäljellä.`;

export const NB = `Neste|Tilbake|Send inn|Fullfør|Gjør ferdig dette lysbildet for å fortsette|
Kursmeny|Innhold|Søk|Søk i kurset|Ingen lysbilder passer|1 lysbilde passer|{n} lysbilder passer|Vis navigasjon|Skjul navigasjon|
{name}, lysbilde {n} av {total}|Lysbilde {n} av {total}|{n} av {total}|Transkripsjon|Notater|Ressurser|Ordliste|Lukk|Språk|Dette lysbildet har ingen notater.|Dette lysbildet har ingen teksting.|
Spill av|Pause|Spill av på nytt|Flytt på tidslinjen til lysbildet|{t} av {d} sekunder|Vis teksting|Skjul teksting|
Innstillinger for tilgjengelighet|Hurtigtaster|Reduser bevegelse|Større teksting|Tekststørrelse|Mer luft i teksten|Bakgrunnslyd|Slå av lyden|Slå på lyden|Volum|Avspillingshastighet|Fullskjerm|Avslutt fullskjerm|
Kurskontroller|Kurset er slutt|Du har fullført kurset|Du har forlatt kurset|Poengsummen din: {score} %|Fremdriften din er lagret. Du kan lukke dette vinduet.|Velkommen tilbake|Vil du fortsette der du slapp?|Fortsett|Start på nytt|Dette lysbildet er laget for en bred skjerm.|Snu telefonen sidelengs|, eller knip for å zoome.|Lukk meldingen|
Riktig svar|Ikke et riktig svar|Riktig plassert|Ikke riktig plassert|Klikk på svaret ditt først.|Velg et svar først.|Dra et element til et mål først.|Skriv et svar først.|
Resultater for {title}|Spørsmål|Resultat|Riktig|Feil|Ikke besvart|Ingen spørsmål.|Poengsum: {score}|ikke vurdert ennå|(bestått ved {pass} %)|Bestått.|Ikke bestått.|{earned} av {max} poeng|Tid igjen: {time}|Brukt tid: {time}|Tiden er ute.|Ett minutt igjen.`;

export const EL = `Επόμενο|Πίσω|Υποβολή|Τέλος|Ολοκληρώστε αυτή τη διαφάνεια για να συνεχίσετε|
Μενού μαθήματος|Περιεχόμενα|Αναζήτηση|Αναζήτηση στο μάθημα|Δεν βρέθηκαν διαφάνειες|Βρέθηκε 1 διαφάνεια|Βρέθηκαν {n} διαφάνειες|Εμφάνιση πλοήγησης|Απόκρυψη πλοήγησης|
{name}, διαφάνεια {n} από {total}|Διαφάνεια {n} από {total}|{n} από {total}|Απομαγνητοφώνηση|Σημειώσεις|Πόροι|Γλωσσάρι|Κλείσιμο|Γλώσσα|Αυτή η διαφάνεια δεν έχει σημειώσεις.|Αυτή η διαφάνεια δεν έχει υπότιτλους.|
Αναπαραγωγή|Παύση|Επανάληψη|Μετακίνηση στη γραμμή χρόνου της διαφάνειας|{t} από {d} δευτερόλεπτα|Εμφάνιση υποτίτλων|Απόκρυψη υποτίτλων|
Ρυθμίσεις προσβασιμότητας|Συντομεύσεις πληκτρολογίου|Μείωση κίνησης|Μεγαλύτεροι υπότιτλοι|Μέγεθος κειμένου|Μεγαλύτερα διαστήματα στο κείμενο|Ήχος φόντου|Σίγαση|Κατάργηση σίγασης|Ένταση|Ταχύτητα αναπαραγωγής|Πλήρης οθόνη|Έξοδος από πλήρη οθόνη|
Στοιχεία ελέγχου μαθήματος|Το μάθημα τελείωσε|Ολοκληρώσατε το μάθημα|Βγήκατε από το μάθημα|Η βαθμολογία σας: {score}%|Η πρόοδός σας αποθηκεύτηκε. Μπορείτε να κλείσετε αυτό το παράθυρο.|Καλώς ήρθατε ξανά|Θέλετε να συνεχίσετε από εκεί που σταματήσατε;|Συνέχεια|Από την αρχή|Αυτή η διαφάνεια έχει σχεδιαστεί για πλατιά οθόνη.|Γυρίστε το τηλέφωνο στο πλάι| ή κάντε ζουμ με δύο δάχτυλα.|Απόρριψη|
Σωστή απάντηση|Μη σωστή απάντηση|Τοποθετήθηκε σωστά|Δεν τοποθετήθηκε σωστά|Κάντε πρώτα κλικ στην απάντησή σας.|Επιλέξτε πρώτα μια απάντηση.|Σύρετε πρώτα ένα στοιχείο σε έναν στόχο.|Πληκτρολογήστε πρώτα μια απάντηση.|
Αποτελέσματα: {title}|Ερώτηση|Αποτέλεσμα|Σωστό|Λάθος|Δεν απαντήθηκε|Δεν υπάρχουν ερωτήσεις.|Βαθμολογία: {score}|δεν έχει βαθμολογηθεί ακόμη|(βάση {pass}%)|Επιτυχία.|Αποτυχία.|{earned} από {max} βαθμούς|Χρόνος που απομένει: {time}|Χρόνος που χρησιμοποιήθηκε: {time}|Ο χρόνος τελείωσε.|Απομένει ένα λεπτό.`;

export const HU = `Tovább|Vissza|Beküldés|Befejezés|A folytatáshoz fejezze be ezt a diát|
Tanfolyam menüje|Tartalom|Keresés|Keresés a tanfolyamban|Nincs egyező dia|1 egyező dia|{n} egyező dia|Navigáció megjelenítése|Navigáció elrejtése|
{name}, {n}. dia, összesen {total}|{n}. dia, összesen {total}|{n} / {total}|Átirat|Jegyzetek|Források|Szójegyzék|Bezárás|Nyelv|Ehhez a diához nincs jegyzet.|Ehhez a diához nincs felirat.|
Lejátszás|Szünet|Újrajátszás|Léptetés a dia idővonalán|{t} / {d} másodperc|Feliratok megjelenítése|Feliratok elrejtése|
Akadálymentességi beállítások|Billentyűparancsok|Kevesebb mozgás|Nagyobb feliratok|Szövegméret|Nagyobb térköz a szövegben|Háttérhang|Némítás|Némítás feloldása|Hangerő|Lejátszási sebesség|Teljes képernyő|Kilépés a teljes képernyőből|
Tanfolyam vezérlői|A tanfolyam véget ért|Befejezte a tanfolyamot|Kilépett a tanfolyamból|Az Ön eredménye: {score}%|Az előrehaladását mentettük. Bezárhatja ezt az ablakot.|Üdvözöljük újra|Onnan szeretné folytatni, ahol abbahagyta?|Folytatás|Újrakezdés|Ez a dia széles képernyőre készült.|Fordítsa el a telefonját|, vagy nagyítson két ujjal.|Elvetés|
Helyes válasz|Nem helyes válasz|Jó helyre került|Nem jó helyre került|Először kattintson a válaszára.|Először válasszon egy választ.|Először húzzon egy elemet egy célra.|Először írjon be egy választ.|
{title} eredményei|Kérdés|Eredmény|Helyes|Helytelen|Nincs megválaszolva|Nincsenek kérdések.|Pontszám: {score}|még nincs értékelve|(ponthatár: {pass}%)|Sikeres.|Sikertelen.|{earned} / {max} pont|Hátralévő idő: {time}|Felhasznált idő: {time}|Lejárt az idő.|Egy perc van hátra.`;

export const RO = `Înainte|Înapoi|Trimite|Finalizare|Terminați acest diapozitiv pentru a continua|
Meniul cursului|Cuprins|Căutare|Căutare în curs|Niciun diapozitiv găsit|1 diapozitiv găsit|Diapozitive găsite: {n}|Afișează navigarea|Ascunde navigarea|
{name}, diapozitivul {n} din {total}|Diapozitivul {n} din {total}|{n} din {total}|Transcriere|Note|Resurse|Glosar|Închide|Limbă|Acest diapozitiv nu are note.|Acest diapozitiv nu are subtitrări.|
Redare|Pauză|Reia redarea|Derulează cronologia diapozitivului|{t} din {d} secunde|Afișează subtitrările|Ascunde subtitrările|
Setări de accesibilitate|Comenzi rapide de la tastatură|Reduce mișcarea|Subtitrări mai mari|Dimensiunea textului|Mai mult spațiu în text|Sunet de fundal|Dezactivează sunetul|Activează sunetul|Volum|Viteză de redare|Ecran complet|Ieșire din ecran complet|
Comenzile cursului|Curs încheiat|Ați terminat cursul|Ați ieșit din curs|Scorul dvs.: {score}%|Progresul dvs. a fost salvat. Puteți închide această fereastră.|Bine ați revenit|Doriți să continuați de unde ați rămas?|Continuă|Ia-o de la capăt|Acest diapozitiv este făcut pentru un ecran lat.|Rotiți telefonul pe orizontală| sau apropiați degetele pentru zoom.|Închide mesajul|
Răspuns corect|Nu este un răspuns corect|Plasat corect|Plasat incorect|Faceți mai întâi clic pe răspuns.|Alegeți mai întâi un răspuns.|Trageți mai întâi un element pe o țintă.|Scrieți mai întâi un răspuns.|
Rezultate: {title}|Întrebare|Rezultat|Corect|Incorect|Fără răspuns|Nicio întrebare.|Scor: {score}|încă fără scor|(prag de promovare {pass}%)|Promovat.|Nepromovat.|{earned} din {max} puncte|Timp rămas: {time}|Timp folosit: {time}|Timpul a expirat.|A mai rămas un minut.`;

export const SK = `Ďalej|Späť|Odoslať|Dokončiť|Ak chcete pokračovať, dokončite túto snímku|
Ponuka kurzu|Obsah|Hľadať|Hľadať v kurze|Žiadne zodpovedajúce snímky|1 zodpovedajúca snímka|Zodpovedajúce snímky: {n}|Zobraziť navigáciu|Skryť navigáciu|
{name}, snímka {n} z {total}|Snímka {n} z {total}|{n} z {total}|Prepis|Poznámky|Zdroje|Slovník pojmov|Zavrieť|Jazyk|Táto snímka nemá poznámky.|Táto snímka nemá titulky.|
Prehrať|Pozastaviť|Prehrať znova|Posunúť časovú os snímky|{t} z {d} sekúnd|Zobraziť titulky|Skryť titulky|
Nastavenia prístupnosti|Klávesové skratky|Obmedziť pohyb|Väčšie titulky|Veľkosť textu|Väčšie medzery v texte|Zvuk na pozadí|Stlmiť|Zrušiť stlmenie|Hlasitosť|Rýchlosť prehrávania|Celá obrazovka|Ukončiť režim celej obrazovky|
Ovládanie kurzu|Kurz sa skončil|Dokončili ste kurz|Opustili ste kurz|Vaše skóre: {score} %|Váš postup bol uložený. Toto okno môžete zavrieť.|Vitajte späť|Chcete pokračovať tam, kde ste skončili?|Pokračovať|Začať odznova|Táto snímka je navrhnutá pre širokú obrazovku.|Otočte telefón na šírku| alebo obraz priblížte dvoma prstami.|Zavrieť upozornenie|
Správna odpoveď|Nesprávna odpoveď|Umiestnené správne|Umiestnené nesprávne|Najprv kliknite na svoju odpoveď.|Najprv vyberte odpoveď.|Najprv presuňte položku na cieľ.|Najprv napíšte odpoveď.|
Výsledky: {title}|Otázka|Výsledok|Správne|Nesprávne|Nezodpovedané|Žiadne otázky.|Skóre: {score}|zatiaľ nehodnotené|(hranica úspešnosti {pass} %)|Splnené.|Nesplnené.|{earned} z {max} bodov|Zostávajúci čas: {time}|Využitý čas: {time}|Čas vypršal.|Zostáva jedna minúta.`;

export const HR = `Dalje|Natrag|Pošalji|Završi|Dovršite ovaj slajd za nastavak|
Izbornik tečaja|Sadržaj|Traži|Pretraži tečaj|Nema odgovarajućih slajdova|1 odgovarajući slajd|Odgovarajući slajdovi: {n}|Prikaži navigaciju|Sakrij navigaciju|
{name}, slajd {n} od {total}|Slajd {n} od {total}|{n} od {total}|Transkript|Bilješke|Resursi|Pojmovnik|Zatvori|Jezik|Ovaj slajd nema bilješki.|Ovaj slajd nema titlova.|
Reproduciraj|Pauziraj|Ponovi|Pomakni vremensku traku slajda|{t} od {d} sekundi|Prikaži titlove|Sakrij titlove|
Postavke pristupačnosti|Tipkovni prečaci|Smanji pokrete|Veći titlovi|Veličina teksta|Veći razmak u tekstu|Pozadinski zvuk|Isključi zvuk|Uključi zvuk|Glasnoća|Brzina reprodukcije|Cijeli zaslon|Izađi iz cijelog zaslona|
Kontrole tečaja|Tečaj je završen|Završili ste tečaj|Izašli ste iz tečaja|Vaš rezultat: {score} %|Vaš je napredak spremljen. Možete zatvoriti ovaj prozor.|Dobro došli natrag|Želite li nastaviti tamo gdje ste stali?|Nastavi|Počni ispočetka|Ovaj je slajd izrađen za široki zaslon.|Okrenite telefon vodoravno| ili zumirajte s dva prsta.|Odbaci|
Točan odgovor|Nije točan odgovor|Točno postavljeno|Nije točno postavljeno|Najprije kliknite svoj odgovor.|Najprije odaberite odgovor.|Najprije povucite stavku na cilj.|Najprije upišite odgovor.|
Rezultati: {title}|Pitanje|Rezultat|Točno|Netočno|Bez odgovora|Nema pitanja.|Rezultat: {score}|još nije ocijenjeno|(prag prolaza {pass} %)|Položeno.|Nije položeno.|{earned} od {max} bodova|Preostalo vrijeme: {time}|Utrošeno vrijeme: {time}|Vrijeme je isteklo.|Preostala je jedna minuta.`;

export const BG = `Напред|Назад|Изпращане|Край|Завършете този слайд, за да продължите|
Меню на курса|Съдържание|Търсене|Търсене в курса|Няма съвпадащи слайдове|1 съвпадащ слайд|Съвпадащи слайдове: {n}|Показване на навигацията|Скриване на навигацията|
{name}, слайд {n} от {total}|Слайд {n} от {total}|{n} от {total}|Препис|Бележки|Ресурси|Речник|Затваряне|Език|Този слайд няма бележки.|Този слайд няма субтитри.|
Пускане|Пауза|Повторно пускане|Придвижване по времевата линия на слайда|{t} от {d} секунди|Показване на субтитрите|Скриване на субтитрите|
Настройки за достъпност|Клавишни комбинации|По-малко движение|По-големи субтитри|Размер на текста|Повече разстояние в текста|Фонов звук|Изключване на звука|Включване на звука|Сила на звука|Скорост на възпроизвеждане|Цял екран|Изход от цял екран|
Контроли на курса|Курсът приключи|Завършихте курса|Излязохте от курса|Вашият резултат: {score}%|Напредъкът ви е запазен. Можете да затворите този прозорец.|Добре дошли отново|Искате ли да продължите оттам, докъдето стигнахте?|Продължаване|Започване отначало|Този слайд е създаден за широк екран.|Завъртете телефона хоризонтално| или мащабирайте с два пръста.|Скриване|
Верен отговор|Не е верен отговор|Поставено правилно|Не е поставено правилно|Първо щракнете върху отговора си.|Първо изберете отговор.|Първо плъзнете елемент върху цел.|Първо въведете отговор.|
Резултати: {title}|Въпрос|Резултат|Вярно|Грешно|Без отговор|Няма въпроси.|Резултат: {score}|още не е оценено|(праг за успех {pass}%)|Успешно.|Неуспешно.|{earned} от {max} точки|Оставащо време: {time}|Използвано време: {time}|Времето изтече.|Остава една минута.`;

export const MS = `Seterusnya|Kembali|Hantar|Tamat|Selesaikan slaid ini untuk meneruskan|
Menu kursus|Kandungan|Cari|Cari dalam kursus|Tiada slaid sepadan|1 slaid sepadan|{n} slaid sepadan|Tunjukkan navigasi|Sembunyikan navigasi|
{name}, slaid {n} daripada {total}|Slaid {n} daripada {total}|{n} daripada {total}|Transkrip|Nota|Sumber|Glosari|Tutup|Bahasa|Slaid ini tiada nota.|Slaid ini tiada sari kata.|
Main|Jeda|Main semula|Gerakkan garis masa slaid|{t} daripada {d} saat|Tunjukkan sari kata|Sembunyikan sari kata|
Tetapan kebolehcapaian|Pintasan papan kekunci|Kurangkan gerakan|Sari kata lebih besar|Saiz teks|Lebih ruang dalam teks|Audio latar|Senyapkan|Nyahsenyap|Kelantangan|Kelajuan main balik|Skrin penuh|Keluar dari skrin penuh|
Kawalan kursus|Kursus tamat|Anda telah menamatkan kursus|Anda telah keluar dari kursus|Skor anda: {score}%|Kemajuan anda telah disimpan. Anda boleh menutup tetingkap ini.|Selamat kembali|Adakah anda mahu menyambung dari tempat anda berhenti?|Sambung|Mula semula|Slaid ini direka untuk skrin lebar.|Pusingkan telefon anda ke sisi|, atau cubit untuk zum.|Tutup mesej|
Jawapan betul|Bukan jawapan betul|Diletakkan dengan betul|Tidak diletakkan dengan betul|Klik jawapan anda dahulu.|Pilih jawapan dahulu.|Seret item ke sasaran dahulu.|Taip jawapan dahulu.|
Keputusan {title}|Soalan|Keputusan|Betul|Salah|Tidak dijawab|Tiada soalan.|Skor: {score}|belum diberi skor|(markah lulus {pass}%)|Lulus.|Tidak lulus.|{earned} daripada {max} mata|Masa berbaki: {time}|Masa digunakan: {time}|Masa tamat.|Tinggal satu minit.`;

export const CA = `Següent|Enrere|Envia|Finalitza|Acabeu aquesta diapositiva per continuar|
Menú del curs|Contingut|Cerca|Cerca al curs|No hi ha cap diapositiva que coincideixi|1 diapositiva coincideix|{n} diapositives coincideixen|Mostra la navegació|Amaga la navegació|
{name}, diapositiva {n} de {total}|Diapositiva {n} de {total}|{n} de {total}|Transcripció|Notes|Recursos|Glossari|Tanca|Idioma|Aquesta diapositiva no té notes.|Aquesta diapositiva no té subtítols.|
Reprodueix|Posa en pausa|Torna a reproduir|Mou la línia de temps de la diapositiva|{t} de {d} segons|Mostra els subtítols|Amaga els subtítols|
Configuració d’accessibilitat|Dreceres de teclat|Redueix el moviment|Subtítols més grans|Mida del text|Més espai al text|Àudio de fons|Silencia|Activa el so|Volum|Velocitat de reproducció|Pantalla completa|Surt de la pantalla completa|
Controls del curs|Curs finalitzat|Heu acabat el curs|Heu sortit del curs|La vostra puntuació: {score}%|S’ha desat el vostre progrés. Podeu tancar aquesta finestra.|Us donem la benvinguda de nou|Voleu continuar on ho vau deixar?|Continua|Torna a començar|Aquesta diapositiva està pensada per a una pantalla ampla.|Gireu el telèfon| o pessigueu per fer zoom.|Descarta|
Resposta correcta|No és una resposta correcta|Col·locat correctament|No col·locat correctament|Primer feu clic a la vostra resposta.|Primer trieu una resposta.|Primer arrossegueu un element a un destí.|Primer escriviu una resposta.|
Resultats de {title}|Pregunta|Resultat|Correcte|Incorrecte|Sense resposta|No hi ha preguntes.|Puntuació: {score}|encara sense puntuació|(nota mínima {pass}%)|Aprovat.|No aprovat.|{earned} de {max} punts|Temps restant: {time}|Temps utilitzat: {time}|S’ha acabat el temps.|Queda un minut.`;

export const FA = `بعدی|قبلی|ارسال|پایان|برای ادامه، این اسلاید را کامل کنید|
منوی دوره|فهرست|جستجو|جستجو در دوره|اسلایدی پیدا نشد|۱ اسلاید پیدا شد|{n} اسلاید پیدا شد|نمایش پیمایش|پنهان کردن پیمایش|
{name}، اسلاید {n} از {total}|اسلاید {n} از {total}|{n} از {total}|متن گفتار|یادداشت‌ها|منابع|واژه‌نامه|بستن|زبان|این اسلاید یادداشتی ندارد.|این اسلاید زیرنویس ندارد.|
پخش|مکث|پخش دوباره|جابه‌جایی در خط زمان اسلاید|{t} از {d} ثانیه|نمایش زیرنویس|پنهان کردن زیرنویس|
تنظیمات دسترس‌پذیری|میان‌برهای صفحه‌کلید|کاهش حرکت|زیرنویس بزرگ‌تر|اندازهٔ متن|فاصلهٔ بیشتر در متن|صدای پس‌زمینه|بی‌صدا کردن|باصدا کردن|بلندی صدا|سرعت پخش|تمام‌صفحه|خروج از تمام‌صفحه|
کنترل‌های دوره|دوره پایان یافت|شما دوره را به پایان رساندید|شما از دوره خارج شدید|امتیاز شما: {score}%|پیشرفت شما ذخیره شد. می‌توانید این پنجره را ببندید.|خوش برگشتید|می‌خواهید از همان جایی که متوقف شدید ادامه دهید؟|ادامه|شروع دوباره|این اسلاید برای صفحهٔ عریض طراحی شده است.|تلفن خود را افقی بگیرید|، یا با دو انگشت بزرگ‌نمایی کنید.|رد کردن|
پاسخ درست|پاسخ درست نیست|درست قرار گرفته|درست قرار نگرفته|اول روی پاسخ خود کلیک کنید.|اول یک پاسخ انتخاب کنید.|اول یک مورد را روی هدف بکشید.|اول یک پاسخ بنویسید.|
نتایج {title}|پرسش|نتیجه|درست|نادرست|بی‌پاسخ|پرسشی وجود ندارد.|امتیاز: {score}|هنوز امتیازی ندارد|(حد قبولی {pass}%)|قبول.|مردود.|{earned} از {max} امتیاز|زمان باقی‌مانده: {time}|زمان صرف‌شده: {time}|زمان تمام شد.|یک دقیقه مانده است.`;

export const FIL = `Susunod|Bumalik|Isumite|Tapusin|Tapusin ang slide na ito para magpatuloy|
Menu ng kurso|Mga nilalaman|Maghanap|Maghanap sa kurso|Walang tumutugmang slide|1 slide ang tumutugma|{n} slide ang tumutugma|Ipakita ang nabigasyon|Itago ang nabigasyon|
{name}, slide {n} ng {total}|Slide {n} ng {total}|{n} ng {total}|Transcript|Mga tala|Mga resource|Glosaryo|Isara|Wika|Walang tala ang slide na ito.|Walang caption ang slide na ito.|
I-play|I-pause|I-play muli|Gumalaw sa timeline ng slide|{t} ng {d} segundo|Ipakita ang mga caption|Itago ang mga caption|
Mga setting ng accessibility|Mga keyboard shortcut|Bawasan ang galaw|Mas malalaking caption|Laki ng teksto|Mas maluwag na teksto|Audio sa background|I-mute|I-unmute|Lakas ng tunog|Bilis ng pag-play|Buong screen|Lumabas sa buong screen|
Mga kontrol ng kurso|Tapos na ang kurso|Natapos mo na ang kurso|Lumabas ka sa kurso|Ang iyong marka: {score}%|Na-save ang iyong progreso. Maaari mo nang isara ang window na ito.|Maligayang pagbabalik|Gusto mo bang magpatuloy kung saan ka huminto?|Magpatuloy|Magsimulang muli|Ginawa ang slide na ito para sa malapad na screen.|Ihiga ang iyong telepono|, o kurutin para mag-zoom.|Alisin|
Tamang sagot|Hindi tamang sagot|Tama ang pagkakalagay|Hindi tama ang pagkakalagay|I-click muna ang iyong sagot.|Pumili muna ng sagot.|Mag-drag muna ng item sa target.|Mag-type muna ng sagot.|
Mga resulta ng {title}|Tanong|Resulta|Tama|Mali|Hindi nasagot|Walang tanong.|Marka: {score}|wala pang marka|(pasadong marka {pass}%)|Pasado.|Hindi pasado.|{earned} ng {max} puntos|Natitirang oras: {time}|Nagamit na oras: {time}|Tapos na ang oras.|Isang minuto na lang.`;

export const SR = `Следеће|Назад|Пошаљи|Заврши|Завршите овај слајд да бисте наставили|
Мени курса|Садржај|Претрага|Претражи курс|Нема одговарајућих слајдова|1 слајд одговара|Одговарајућих слајдова: {n}|Прикажи навигацију|Сакриј навигацију|
{name}, слајд {n} од {total}|Слајд {n} од {total}|{n} од {total}|Транскрипт|Белешке|Ресурси|Речник појмова|Затвори|Језик|Овај слајд нема белешке.|Овај слајд нема титлове.|
Пусти|Паузирај|Пусти поново|Помери временску линију слајда|{t} од {d} секунди|Прикажи титлове|Сакриј титлове|
Подешавања приступачности|Пречице на тастатури|Смањи покрете|Већи титлови|Величина текста|Већи размак у тексту|Звук у позадини|Искључи звук|Укључи звук|Јачина звука|Брзина репродукције|Цео екран|Изађи из целог екрана|
Контроле курса|Курс је завршен|Завршили сте курс|Изашли сте из курса|Ваш резултат: {score}%|Ваш напредак је сачуван. Можете да затворите овај прозор.|Добро дошли назад|Желите ли да наставите тамо где сте стали?|Настави|Почни испочетка|Овај слајд је предвиђен за широк екран.|Окрените телефон водоравно|, или раширите прсте за зумирање.|Одбаци|
Тачан одговор|Није тачан одговор|Правилно постављено|Није правилно постављено|Прво кликните на одговор.|Прво изаберите одговор.|Прво превуците ставку на циљ.|Прво упишите одговор.|
Резултати: {title}|Питање|Резултат|Тачно|Нетачно|Без одговора|Нема питања.|Резултат: {score}|још није оцењено|(пролазни резултат {pass}%)|Положено.|Није положено.|{earned} од {max} поена|Преостало време: {time}|Утрошено време: {time}|Време је истекло.|Остао је један минут.`;

export const SL = `Naprej|Nazaj|Pošlji|Končaj|Za nadaljevanje dokončajte ta diapozitiv|
Meni tečaja|Vsebina|Iskanje|Išči po tečaju|Ni ustreznih diapozitivov|1 ustrezen diapozitiv|Ustreznih diapozitivov: {n}|Pokaži krmarjenje|Skrij krmarjenje|
{name}, diapozitiv {n} od {total}|Diapozitiv {n} od {total}|{n} od {total}|Prepis|Opombe|Viri|Slovar izrazov|Zapri|Jezik|Ta diapozitiv nima opomb.|Ta diapozitiv nima podnapisov.|
Predvajaj|Začasno ustavi|Predvajaj znova|Premik po časovnici diapozitiva|{t} od {d} sekund|Pokaži podnapise|Skrij podnapise|
Nastavitve dostopnosti|Bližnjice na tipkovnici|Zmanjšaj gibanje|Večji podnapisi|Velikost besedila|Več razmika v besedilu|Zvok v ozadju|Izklopi zvok|Vklopi zvok|Glasnost|Hitrost predvajanja|Celoten zaslon|Zapri celozaslonski način|
Kontrolniki tečaja|Tečaj je končan|Tečaj ste dokončali|Tečaj ste zapustili|Vaš rezultat: {score} %|Vaš napredek je shranjen. To okno lahko zaprete.|Dobrodošli nazaj|Želite nadaljevati tam, kjer ste končali?|Nadaljuj|Začni znova|Ta diapozitiv je zasnovan za širok zaslon.|Obrnite telefon vodoravno|, ali razmaknite prste za povečavo.|Opusti|
Pravilen odgovor|Ni pravilen odgovor|Pravilno postavljeno|Ni pravilno postavljeno|Najprej kliknite svoj odgovor.|Najprej izberite odgovor.|Najprej povlecite element na cilj.|Najprej vnesite odgovor.|
Rezultati: {title}|Vprašanje|Rezultat|Pravilno|Nepravilno|Brez odgovora|Ni vprašanj.|Rezultat: {score}|še ni ocenjeno|(meja za uspeh {pass} %)|Uspešno.|Neuspešno.|{earned} od {max} točk|Preostali čas: {time}|Porabljeni čas: {time}|Čas je potekel.|Še ena minuta.`;

export const LT = `Toliau|Atgal|Pateikti|Baigti|Norėdami tęsti, užbaikite šią skaidrę|
Kurso meniu|Turinys|Ieškoti|Ieškoti kurse|Atitinkančių skaidrių nėra|Atitinka 1 skaidrė|Atitinkančių skaidrių: {n}|Rodyti naršymą|Slėpti naršymą|
{name}, skaidrė {n} iš {total}|Skaidrė {n} iš {total}|{n} iš {total}|Nuorašas|Pastabos|Ištekliai|Žodynėlis|Uždaryti|Kalba|Ši skaidrė neturi pastabų.|Ši skaidrė neturi subtitrų.|
Leisti|Pristabdyti|Leisti iš naujo|Slinkti skaidrės laiko juosta|{t} iš {d} sek.|Rodyti subtitrus|Slėpti subtitrus|
Pritaikymo neįgaliesiems nustatymai|Spartieji klavišai|Sumažinti judėjimą|Didesni subtitrai|Teksto dydis|Didesni tarpai tekste|Foninis garsas|Išjungti garsą|Įjungti garsą|Garsumas|Leidimo greitis|Visas ekranas|Išeiti iš viso ekrano|
Kurso valdikliai|Kursas baigtas|Jūs baigėte kursą|Jūs išėjote iš kurso|Jūsų rezultatas: {score} %|Jūsų pažanga įrašyta. Galite uždaryti šį langą.|Sveiki sugrįžę|Ar norite tęsti nuo ten, kur sustojote?|Tęsti|Pradėti iš naujo|Ši skaidrė skirta plačiam ekranui.|Pasukite telefoną horizontaliai|, arba priartinkite pirštais.|Atmesti|
Teisingas atsakymas|Neteisingas atsakymas|Padėta teisingai|Padėta neteisingai|Pirmiausia spustelėkite atsakymą.|Pirmiausia pasirinkite atsakymą.|Pirmiausia nuvilkite elementą į tikslą.|Pirmiausia įveskite atsakymą.|
Rezultatai: {title}|Klausimas|Rezultatas|Teisingai|Neteisingai|Neatsakyta|Klausimų nėra.|Rezultatas: {score}|dar neįvertinta|(išlaikymo riba {pass} %)|Išlaikyta.|Neišlaikyta.|{earned} iš {max} taškų|Liko laiko: {time}|Sunaudota laiko: {time}|Laikas baigėsi.|Liko viena minutė.`;

export const LV = `Tālāk|Atpakaļ|Iesniegt|Pabeigt|Lai turpinātu, pabeidziet šo slaidu|
Kursa izvēlne|Saturs|Meklēt|Meklēt kursā|Nav atbilstošu slaidu|Atbilst 1 slaids|Atbilstošie slaidi: {n}|Rādīt navigāciju|Paslēpt navigāciju|
{name}, {n}. slaids no {total}|{n}. slaids no {total}|{n} no {total}|Atšifrējums|Piezīmes|Resursi|Terminu vārdnīca|Aizvērt|Valoda|Šim slaidam nav piezīmju.|Šim slaidam nav subtitru.|
Atskaņot|Pauzēt|Atskaņot vēlreiz|Pārvietoties slaida laika joslā|{t} no {d} sekundēm|Rādīt subtitrus|Paslēpt subtitrus|
Pieejamības iestatījumi|Īsinājumtaustiņi|Samazināt kustību|Lielāki subtitri|Teksta lielums|Lielākas atstarpes tekstā|Fona skaņa|Izslēgt skaņu|Ieslēgt skaņu|Skaļums|Atskaņošanas ātrums|Pilnekrāna režīms|Iziet no pilnekrāna režīma|
Kursa vadīklas|Kurss beidzies|Jūs esat pabeidzis kursu|Jūs esat izgājis no kursa|Jūsu rezultāts: {score}%|Jūsu progress ir saglabāts. Varat aizvērt šo logu.|Laipni lūdzam atpakaļ|Vai vēlaties turpināt no vietas, kur beidzāt?|Turpināt|Sākt no jauna|Šis slaids ir paredzēts platam ekrānam.|Pagrieziet tālruni horizontāli|, vai tuviniet ar pirkstiem.|Nerādīt|
Pareizā atbilde|Nav pareizā atbilde|Novietots pareizi|Novietots nepareizi|Vispirms noklikšķiniet uz atbildes.|Vispirms izvēlieties atbildi.|Vispirms velciet vienumu uz mērķi.|Vispirms ierakstiet atbildi.|
Rezultāti: {title}|Jautājums|Rezultāts|Pareizi|Nepareizi|Nav atbildēts|Nav jautājumu.|Rezultāts: {score}|vēl nav novērtēts|(nokārtošanas slieksnis {pass}%)|Nokārtots.|Nav nokārtots.|{earned} no {max} punktiem|Atlikušais laiks: {time}|Izmantotais laiks: {time}|Laiks ir beidzies.|Atlikusi viena minūte.`;

export const ET = `Edasi|Tagasi|Esita|Lõpeta|Jätkamiseks lõpetage see slaid|
Kursuse menüü|Sisukord|Otsi|Otsi kursusest|Sobivaid slaide pole|Sobib 1 slaid|Sobivaid slaide: {n}|Näita navigeerimist|Peida navigeerimine|
{name}, slaid {n}/{total}|Slaid {n}/{total}|{n}/{total}|Transkriptsioon|Märkmed|Materjalid|Sõnastik|Sulge|Keel|Sellel slaidil pole märkmeid.|Sellel slaidil pole subtiitreid.|
Esita|Peata|Esita uuesti|Liigu slaidi ajajoonel|{t}/{d} sekundit|Näita subtiitreid|Peida subtiitrid|
Hõlbustuse seaded|Kiirklahvid|Vähenda liikumist|Suuremad subtiitrid|Teksti suurus|Suuremad vahed tekstis|Taustaheli|Vaigista|Lülita heli sisse|Helitugevus|Esituskiirus|Täisekraan|Välju täisekraanist|
Kursuse juhtnupud|Kursus on lõppenud|Olete kursuse lõpetanud|Olete kursusest väljunud|Teie tulemus: {score}%|Teie edenemine on salvestatud. Võite selle akna sulgeda.|Tere tulemast tagasi|Kas soovite jätkata sealt, kus pooleli jäite?|Jätka|Alusta algusest|See slaid on mõeldud laiale ekraanile.|Pöörake telefon külili|, või suumige sõrmedega.|Loobu|
Õige vastus|Vale vastus|Õigesti paigutatud|Valesti paigutatud|Klõpsake kõigepealt oma vastust.|Valige kõigepealt vastus.|Lohistage kõigepealt üksus sihtkohta.|Tippige kõigepealt vastus.|
Tulemused: {title}|Küsimus|Tulemus|Õige|Vale|Vastamata|Küsimusi pole.|Tulemus: {score}|pole veel hinnatud|(läbimise piir {pass}%)|Läbitud.|Läbimata.|{earned}/{max} punkti|Aega jäänud: {time}|Aega kulunud: {time}|Aeg on läbi.|Jäänud on üks minut.`;

export const IS = `Áfram|Til baka|Senda|Ljúka|Ljúktu við þessa glæru til að halda áfram|
Valmynd námskeiðs|Efnisyfirlit|Leita|Leita í námskeiðinu|Engar glærur fundust|1 glæra fannst|Glærur sem fundust: {n}|Sýna leiðsögn|Fela leiðsögn|
{name}, glæra {n} af {total}|Glæra {n} af {total}|{n} af {total}|Afrit|Glósur|Ítarefni|Orðalisti|Loka|Tungumál|Engar glósur fylgja þessari glæru.|Enginn skjátexti fylgir þessari glæru.|
Spila|Gera hlé|Spila aftur|Færa til á tímalínu glærunnar|{t} af {d} sekúndum|Sýna skjátexta|Fela skjátexta|
Aðgengisstillingar|Flýtilyklar|Minni hreyfing|Stærri skjátexti|Leturstærð|Meira bil í texta|Bakgrunnshljóð|Slökkva á hljóði|Kveikja á hljóði|Hljóðstyrkur|Spilunarhraði|Allur skjárinn|Hætta í öllum skjánum|
Stýringar námskeiðs|Námskeiði lokið|Þú hefur lokið námskeiðinu|Þú hefur farið út úr námskeiðinu|Einkunn þín: {score}%|Framvinda þín var vistuð. Þú getur lokað þessum glugga.|Velkomin aftur|Viltu halda áfram þar sem frá var horfið?|Halda áfram|Byrja upp á nýtt|Þessi glæra er gerð fyrir breiðan skjá.|Snúðu símanum á hlið|, eða stækkaðu með fingrunum.|Hunsa|
Rétt svar|Ekki rétt svar|Rétt staðsett|Ekki rétt staðsett|Smelltu fyrst á svarið þitt.|Veldu fyrst svar.|Dragðu fyrst atriði á áfangastað.|Sláðu fyrst inn svar.|
Niðurstöður: {title}|Spurning|Niðurstaða|Rétt|Rangt|Ósvarað|Engar spurningar.|Einkunn: {score}|ekki enn metið|(lágmarkseinkunn {pass}%)|Staðist.|Ekki staðist.|{earned} af {max} stigum|Tími eftir: {time}|Tími notaður: {time}|Tíminn er liðinn.|Ein mínúta eftir.`;

export const GL = `Seguinte|Atrás|Enviar|Rematar|Remate esta diapositiva para continuar|
Menú do curso|Contido|Buscar|Buscar no curso|Ningunha diapositiva coincide|1 diapositiva coincide|{n} diapositivas coinciden|Amosar a navegación|Agochar a navegación|
{name}, diapositiva {n} de {total}|Diapositiva {n} de {total}|{n} de {total}|Transcrición|Notas|Recursos|Glosario|Pechar|Idioma|Esta diapositiva non ten notas.|Esta diapositiva non ten subtítulos.|
Reproducir|Pausar|Reproducir de novo|Mover a liña de tempo da diapositiva|{t} de {d} segundos|Amosar os subtítulos|Agochar os subtítulos|
Opcións de accesibilidade|Atallos de teclado|Reducir o movemento|Subtítulos máis grandes|Tamaño do texto|Máis espazo no texto|Audio de fondo|Silenciar|Activar o son|Volume|Velocidade de reprodución|Pantalla completa|Saír da pantalla completa|
Controis do curso|Curso rematado|Rematou o curso|Saíu do curso|A súa puntuación: {score}%|Gardouse o seu progreso. Pode pechar esta xanela.|Dámoslle a benvida de novo|Quere continuar onde o deixou?|Continuar|Comezar de novo|Esta diapositiva está deseñada para unha pantalla ancha.|Xire o teléfono|, ou belisque para ampliar.|Descartar|
Resposta correcta|Non é unha resposta correcta|Colocado correctamente|Non colocado correctamente|Primeiro prema na súa resposta.|Primeiro escolla unha resposta.|Primeiro arrastre un elemento a un destino.|Primeiro escriba unha resposta.|
Resultados de {title}|Pregunta|Resultado|Correcta|Incorrecta|Sen responder|Non hai preguntas.|Puntuación: {score}|aínda sen puntuar|(nota para aprobar {pass}%)|Aprobado.|Non aprobado.|{earned} de {max} puntos|Tempo restante: {time}|Tempo usado: {time}|Rematou o tempo.|Queda un minuto.`;

export const AF = `Volgende|Terug|Dien in|Voltooi|Voltooi hierdie skyfie om voort te gaan|
Kursuskieslys|Inhoud|Soek|Deursoek die kursus|Geen skyfies stem ooreen nie|1 skyfie stem ooreen|{n} skyfies stem ooreen|Wys navigasie|Versteek navigasie|
{name}, skyfie {n} van {total}|Skyfie {n} van {total}|{n} van {total}|Transkripsie|Notas|Hulpbronne|Woordelys|Maak toe|Taal|Hierdie skyfie het geen notas nie.|Hierdie skyfie het geen onderskrifte nie.|
Speel|Onderbreek|Speel weer|Beweeg op die skyfie se tydlyn|{t} van {d} sekondes|Wys onderskrifte|Versteek onderskrifte|
Toeganklikheidinstellings|Sleutelbordkortpaaie|Verminder beweging|Groter onderskrifte|Teksgrootte|Meer spasie in teks|Agtergrondklank|Demp|Ontdemp|Volume|Speelspoed|Volskerm|Verlaat volskerm|
Kursuskontroles|Kursus beëindig|U het die kursus voltooi|U het die kursus verlaat|U punt: {score}%|U vordering is gestoor. U kan hierdie venster toemaak.|Welkom terug|Wil u voortgaan waar u opgehou het?|Gaan voort|Begin oor|Hierdie skyfie is vir ’n wye skerm uitgelê.|Draai u foon dwars|, of knyp om te zoem.|Verwerp|
Korrekte antwoord|Nie ’n korrekte antwoord nie|Korrek geplaas|Nie korrek geplaas nie|Klik eers op u antwoord.|Kies eers ’n antwoord.|Sleep eers ’n item na ’n teiken.|Tik eers ’n antwoord.|
Uitslae: {title}|Vraag|Uitslag|Korrek|Verkeerd|Nie beantwoord nie|Geen vrae nie.|Punt: {score}|nog nie gepunt nie|(slaagpunt {pass}%)|Geslaag.|Nie geslaag nie.|{earned} van {max} punte|Tyd oor: {time}|Tyd gebruik: {time}|Die tyd is om.|Een minuut oor.`;

export const SW = `Endelea|Rudi|Wasilisha|Maliza|Maliza slaidi hii ili kuendelea|
Menyu ya kozi|Yaliyomo|Tafuta|Tafuta katika kozi|Hakuna slaidi inayolingana|Slaidi 1 inalingana|Slaidi {n} zinalingana|Onyesha urambazaji|Ficha urambazaji|
{name}, slaidi {n} kati ya {total}|Slaidi {n} kati ya {total}|{n} kati ya {total}|Nakala ya maneno|Vidokezo|Nyenzo|Faharasa|Funga|Lugha|Slaidi hii haina vidokezo.|Slaidi hii haina manukuu.|
Cheza|Sitisha|Cheza tena|Sogea kwenye mstari wa muda wa slaidi|Sekunde {t} kati ya {d}|Onyesha manukuu|Ficha manukuu|
Mipangilio ya ufikivu|Njia za mkato za kibodi|Punguza mwendo|Manukuu makubwa zaidi|Ukubwa wa maandishi|Nafasi zaidi katika maandishi|Sauti ya usuli|Zima sauti|Washa sauti|Kiwango cha sauti|Kasi ya kucheza|Skrini nzima|Ondoka kwenye skrini nzima|
Vidhibiti vya kozi|Kozi imeisha|Umemaliza kozi|Umeondoka kwenye kozi|Alama yako: {score}%|Maendeleo yako yamehifadhiwa. Unaweza kufunga dirisha hili.|Karibu tena|Je, ungependa kuendelea ulipoishia?|Endelea|Anza upya|Slaidi hii imeundwa kwa skrini pana.|Geuza simu yako upande|, au bana ili kukuza.|Ondoa|
Jibu sahihi|Si jibu sahihi|Imewekwa sahihi|Haijawekwa sahihi|Kwanza bofya jibu lako.|Kwanza chagua jibu.|Kwanza buruta kipengee hadi kwenye lengo.|Kwanza andika jibu.|
Matokeo ya {title}|Swali|Matokeo|Sahihi|Si sahihi|Halijajibiwa|Hakuna maswali.|Alama: {score}|bado haijapewa alama|(alama ya kufaulu {pass}%)|Umefaulu.|Hujafaulu.|Pointi {earned} kati ya {max}|Muda uliobaki: {time}|Muda uliotumika: {time}|Muda umeisha.|Imebaki dakika moja.`;

export const BN = `পরবর্তী|পূর্ববর্তী|জমা দিন|শেষ করুন|এগিয়ে যেতে এই স্লাইডটি শেষ করুন|
কোর্স মেনু|সূচিপত্র|খুঁজুন|কোর্সে খুঁজুন|কোনো স্লাইড মেলেনি|১টি স্লাইড মিলেছে|{n}টি স্লাইড মিলেছে|নেভিগেশন দেখান|নেভিগেশন লুকান|
{name}, {total}টির মধ্যে স্লাইড {n}|{total}টির মধ্যে স্লাইড {n}|{total}টির মধ্যে {n}|প্রতিলিপি|নোট|রিসোর্স|শব্দকোষ|বন্ধ করুন|ভাষা|এই স্লাইডে কোনো নোট নেই।|এই স্লাইডে কোনো ক্যাপশন নেই।|
চালান|বিরতি দিন|আবার চালান|স্লাইডের টাইমলাইনে সরুন|{d} সেকেন্ডের মধ্যে {t}|ক্যাপশন দেখান|ক্যাপশন লুকান|
অ্যাক্সেসিবিলিটি সেটিংস|কিবোর্ড শর্টকাট|নড়াচড়া কমান|বড় ক্যাপশন|লেখার আকার|লেখায় বেশি ফাঁক|পটভূমির অডিও|মিউট করুন|আনমিউট করুন|ভলিউম|চালানোর গতি|পূর্ণ স্ক্রিন|পূর্ণ স্ক্রিন থেকে বেরোন|
কোর্স নিয়ন্ত্রণ|কোর্স শেষ|আপনি কোর্সটি শেষ করেছেন|আপনি কোর্স থেকে বেরিয়ে গেছেন|আপনার স্কোর: {score}%|আপনার অগ্রগতি সংরক্ষণ করা হয়েছে। আপনি এই উইন্ডোটি বন্ধ করতে পারেন।|আবার স্বাগতম|আপনি যেখানে থেমেছিলেন সেখান থেকে শুরু করতে চান?|চালিয়ে যান|আবার শুরু করুন|এই স্লাইডটি চওড়া স্ক্রিনের জন্য সাজানো।|ফোনটি আড়াআড়ি ঘোরান|, অথবা দুই আঙুলে জুম করুন।|বাদ দিন|
সঠিক উত্তর|সঠিক উত্তর নয়|সঠিক জায়গায় রাখা হয়েছে|সঠিক জায়গায় রাখা হয়নি|আগে আপনার উত্তরে ক্লিক করুন।|আগে একটি উত্তর বেছে নিন।|আগে একটি আইটেম টেনে লক্ষ্যে রাখুন।|আগে একটি উত্তর লিখুন।|
{title}-এর ফলাফল|প্রশ্ন|ফলাফল|সঠিক|ভুল|উত্তর দেওয়া হয়নি|কোনো প্রশ্ন নেই।|স্কোর: {score}|এখনও স্কোর হয়নি|(পাস নম্বর {pass}%)|উত্তীর্ণ।|উত্তীর্ণ নয়।|{max} পয়েন্টের মধ্যে {earned}|বাকি সময়: {time}|ব্যবহৃত সময়: {time}|সময় শেষ।|এক মিনিট বাকি।`;

export const UR = `اگلا|پچھلا|جمع کرائیں|ختم کریں|جاری رکھنے کے لیے یہ سلائیڈ مکمل کریں|
کورس مینو|فہرست|تلاش کریں|کورس میں تلاش کریں|کوئی سلائیڈ نہیں ملی|1 سلائیڈ ملی|{n} سلائیڈیں ملیں|نیویگیشن دکھائیں|نیویگیشن چھپائیں|
{name}، {total} میں سے سلائیڈ {n}|{total} میں سے سلائیڈ {n}|{total} میں سے {n}|تحریری متن|نوٹس|وسائل|فرہنگ|بند کریں|زبان|اس سلائیڈ کے کوئی نوٹس نہیں ہیں۔|اس سلائیڈ کے کوئی کیپشن نہیں ہیں۔|
چلائیں|روکیں|دوبارہ چلائیں|سلائیڈ کی ٹائم لائن پر آگے پیچھے جائیں|{d} میں سے {t} سیکنڈ|کیپشن دکھائیں|کیپشن چھپائیں|
رسائی کی ترتیبات|کی بورڈ شارٹ کٹس|حرکت کم کریں|بڑے کیپشن|متن کا سائز|متن میں زیادہ فاصلہ|پس منظر کی آواز|آواز بند کریں|آواز کھولیں|آواز کی سطح|چلانے کی رفتار|پوری اسکرین|پوری اسکرین سے نکلیں|
کورس کے کنٹرول|کورس ختم ہوا|آپ نے کورس مکمل کر لیا ہے|آپ کورس سے نکل گئے ہیں|آپ کا اسکور: {score}%|آپ کی پیش رفت محفوظ ہو گئی ہے۔ آپ یہ ونڈو بند کر سکتے ہیں۔|دوبارہ خوش آمدید|کیا آپ وہیں سے جاری رکھنا چاہتے ہیں جہاں چھوڑا تھا؟|جاری رکھیں|شروع سے کریں|یہ سلائیڈ چوڑی اسکرین کے لیے بنائی گئی ہے۔|اپنا فون آڑا کریں|، یا چٹکی سے زوم کریں۔|ہٹائیں|
درست جواب|درست جواب نہیں|درست جگہ رکھا گیا|درست جگہ نہیں رکھا گیا|پہلے اپنے جواب پر کلک کریں۔|پہلے کوئی جواب منتخب کریں۔|پہلے کوئی آئٹم ہدف پر گھسیٹیں۔|پہلے جواب لکھیں۔|
{title} کے نتائج|سوال|نتیجہ|درست|غلط|جواب نہیں دیا گیا|کوئی سوال نہیں۔|اسکور: {score}|ابھی اسکور نہیں ہوا|(کامیابی کا اسکور {pass}%)|کامیاب۔|ناکام۔|{max} میں سے {earned} پوائنٹس|باقی وقت: {time}|استعمال شدہ وقت: {time}|وقت ختم ہو گیا۔|ایک منٹ باقی ہے۔`;

export const TA = `அடுத்து|பின்செல்|சமர்ப்பி|முடி|தொடர இந்த ஸ்லைடை முடிக்கவும்|
பாட மெனு|உள்ளடக்கம்|தேடு|பாடத்தில் தேடு|பொருந்தும் ஸ்லைடுகள் இல்லை|1 ஸ்லைடு பொருந்துகிறது|{n} ஸ்லைடுகள் பொருந்துகின்றன|வழிசெலுத்தலைக் காட்டு|வழிசெலுத்தலை மறை|
{name}, ஸ்லைடு {n} / {total}|ஸ்லைடு {n} / {total}|{n} / {total}|உரைவடிவம்|குறிப்புகள்|வளங்கள்|சொற்களஞ்சியம்|மூடு|மொழி|இந்த ஸ்லைடில் குறிப்புகள் இல்லை.|இந்த ஸ்லைடில் வசனங்கள் இல்லை.|
இயக்கு|இடைநிறுத்து|மீண்டும் இயக்கு|ஸ்லைடின் காலவரிசையில் நகர்த்து|{t} / {d} விநாடிகள்|வசனங்களைக் காட்டு|வசனங்களை மறை|
அணுகல்தன்மை அமைப்புகள்|விசைப்பலகை குறுக்குவழிகள்|அசைவைக் குறை|பெரிய வசனங்கள்|உரை அளவு|உரையில் அதிக இடைவெளி|பின்னணி ஒலி|ஒலியை முடக்கு|ஒலியை இயக்கு|ஒலியளவு|இயக்க வேகம்|முழுத்திரை|முழுத்திரையிலிருந்து வெளியேறு|
பாடக் கட்டுப்பாடுகள்|பாடம் முடிந்தது|நீங்கள் பாடத்தை முடித்துவிட்டீர்கள்|நீங்கள் பாடத்திலிருந்து வெளியேறிவிட்டீர்கள்|உங்கள் மதிப்பெண்: {score}%|உங்கள் முன்னேற்றம் சேமிக்கப்பட்டது. இந்தச் சாளரத்தை மூடலாம்.|மீண்டும் வருக|நீங்கள் விட்ட இடத்திலிருந்து தொடர விரும்புகிறீர்களா?|தொடர்|முதலிலிருந்து தொடங்கு|இந்த ஸ்லைடு அகலமான திரைக்காக அமைக்கப்பட்டது.|தொலைபேசியைக் கிடைமட்டமாகத் திருப்பவும்|, அல்லது விரல்களால் பெரிதாக்கவும்.|நிராகரி|
சரியான பதில்|சரியான பதில் அல்ல|சரியாக வைக்கப்பட்டது|சரியாக வைக்கப்படவில்லை|முதலில் உங்கள் பதிலைக் கிளிக் செய்யவும்.|முதலில் ஒரு பதிலைத் தேர்ந்தெடுக்கவும்.|முதலில் ஒரு உருப்படியை இலக்கிற்கு இழுக்கவும்.|முதலில் ஒரு பதிலைத் தட்டச்சு செய்யவும்.|
{title} முடிவுகள்|கேள்வி|முடிவு|சரி|தவறு|பதிலளிக்கப்படவில்லை|கேள்விகள் இல்லை.|மதிப்பெண்: {score}|இன்னும் மதிப்பிடப்படவில்லை|(தேர்ச்சி மதிப்பெண் {pass}%)|தேர்ச்சி.|தேர்ச்சி இல்லை.|{earned} / {max} புள்ளிகள்|மீதமுள்ள நேரம்: {time}|பயன்படுத்திய நேரம்: {time}|நேரம் முடிந்தது.|ஒரு நிமிடம் மீதமுள்ளது.`;
