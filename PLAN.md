# План переноса движка GNU Backgammon (C) на Android ARM64

## 1. Источник исходников и состав Headless C-ядра

- **Базовый релиз:** официальный архив `gnubg-release-1.08.003-sources.tar.gz` с `https://ftp.gnu.org/gnu/gnubg/`.
- **Целевая архитектура:** Android NDK `arm64-v8a` (Clang, C11, `-O3 -ffast-math`), сборка в `libgnubg.so`.
- **Отключаемые подсистемы:** GTK+, GLib/GObject, Cairo, Pango, FreeType, Board3D/OpenGL, Python, Guile, SQLite, libxml2, звук и CLI-readline.

### Минимальный набор оригинальных файлов GNUbg (`native/gnubg/`)
1. **Математика, нейросеть и утилиты (`lib/`):**
   - `lib/neuralnet.c`, `lib/neuralnet.h` — прямой проход MLP-нейросетей (контакт, гонка, crashed) и чтение бинарных весов.
   - `lib/cache.c`, `lib/cache.h` — хэш-кэш оценок позиций (`evalCache`).
   - `lib/isaac.c`, `lib/isaac.h`, `lib/isaacs.h` — ГСЧ ISAAC для честной генерации костей.
   - `lib/md5.c`, `lib/md5.h`, `lib/list.c`, `lib/list.h`, `lib/simd.h` — вспомогательные структуры и выравнивание памяти.
2. **Логика нард, правила, оценка и эндшпиль (корень `gnubg/`):**
   - `eval.c`, `eval.h` — генератор всех легальных ходов (`GenerateMoves`), оценка позиции (`EvaluatePosition`), поиск лучшего хода (`FindBestMove` / `FindnSaveBestMoves`), расчёт куба.
   - `positionid.c`, `positionid.h` — кодирование доски `TanBoard[2][25]` в ключ и Position ID.
   - `matchid.c`, `matchid.h` — кодирование состояния матча, счёта и куба.
   - `matchequity.c`, `matchequity.h`, `mec.c`, `mec.h` — таблицы эквити матча (MET).
   - `bearoff.c`, `bearoff.h`, `bearoffgammon.c`, `bearoffgammon.h` — работа с эндшпильными базами `.bd`.
   - `multithread.h` — заголовки синхронизации (в однопоточном режиме `USE_MULTITHREAD` отключён).

### Заглушки и шимы (`native/shims/`)
- **`config.h`** — фиксированный конфиг для Android ARM64 (`USE_GTK=0`, `USE_PYTHON=0`, `USE_SQLITE=0`, `USE_BOARD3D=0`, `USE_MULTITHREAD=0`, отключение x86 SSE/AVX, `HAVE_MMAP=1`).
- **Лёгкий шим `glib.h` (`glib/gstdio.h`, `glib/gi18n.h`)** — исходники `eval.c` и `bearoff.c` используют базовые типы и макросы GLib (`gboolean`, `gint`, `guint`, `g_malloc`, `g_free`, `g_snprintf`, `g_ascii_strtod`, `GMappedFile`). Компактный header-шим отображает их напрямую на C11 (`stdint.h`, `stdlib.h`, `stdio.h`) и POSIX `mmap`, полностью избавляя от сборки GLib.
- **`gnubg_stubs.c`** — заглушки для UI/CLI-символов (`fInterrupt`, `fnAction`, `outputerrf`, `szDataDir`) и встроенная в C-массив стандартная таблица MET (Kazaross-XG2), что исключает зависимость от `libxml2`.

---

## 2. Упаковка и загрузка `gnubg.weights` и баз Bearoff (`.bd`)

1. **Генерация бинарных файлов в CI (GitHub Actions):**
   - На Linux-хосте из исходников `1.08.003` компилируются штатные консольные утилиты `makeweights` и `makebearoff`.
   - Текстовый `gnubg.weights` конвертируется в быстрый бинарный файл `gnubg.wd` (~1.7 МБ).
   - Генерируются эндшпильные базы: односторонняя `gnubg_os0.bd` (6 пунктов, 15 шашек, ~1.4 МБ) и компактная двусторонняя `gnubg_ts0.bd` (6 пунктов, 5–6 шашек, ~1.1–6.3 МБ). Артефакты кэшируются в `actions/cache`.
2. **Хранение и доступ на устройстве:**
   - Файлы `gnubg.wd`, `gnubg_os0.bd`, `gnubg_ts0.bd` помещаются в `assets/engine/` (в сжатом APK занимают ~2.5–4.5 МБ).
   - При первом запуске приложение копирует их из `AssetManager` во внутреннюю папку `context.filesDir/engine/`.
   - C-ядро загружает `gnubg.wd` через `fopen`, а базы `.bd` отображает в память через `mmap` (мгновенный старт и минимальный расход RAM). Дополнительно поддерживается подхват внешних `.bd` баз из `filesDir/engine/`.

---

## 3. Минимальный C API и JNI-мост

Чистый C-фасад `native/gnubg_api.h` изолирует внутренние структуры GNUbg от JNI и позволяет тестировать движок на Linux в CI:

| C API функция | Назначение |
| :--- | :--- |
| `gnubg_init(const char *data_dir)` | Инициализация `evalCache`, ISAAC RNG, таблицы MET, загрузка `gnubg.wd` и `.bd` баз. |
| `gnubg_new_game(int match_to, int ai_plies)` | Сброс доски `TanBoard` в начальную позицию коротких нард, сброс счёта и куба. |
| `gnubg_roll_dice(int out_dice[2])` | Бросок двух кубиков (`1..6`) через ISAAC и запись текущего броска в состояние игры. |
| `gnubg_get_legal_moves(...)` | Генерация всех полных допустимых ходов для текущих костей (с учётом бара и старшей кости). |
| `gnubg_make_move(const int move[8])` | Применение выбранного хода (` до 4 полуходов from/to`), сбивание на бар, проверка победы/марса/кокса. |
| `gnubg_evaluate_position(float probs[5], float *eq)` | Расчёт 5 вероятностей (`Win`, `WinGammon`, `WinBG`, `LoseGammon`, `LoseBG`) и эквити позиции. |
| `gnubg_best_move(int plies, int out_move[8], float *eq)` | Поиск лучшего хода на глубине `0..2 ply` для ответа ИИ или подсказки (`Hint`) игроку. |

**JNI-мост (`native/jni_bridge.c` -> `com.gnubg.android.EngineBridge`):** экспортирует эти 7 методов в Kotlin, сериализуя состояние доски, костей, оценки и списка легальных ходов в компактный JSON.

---

## 4. Выбор сенсорного UI для минимального APK

**Рекомендуемый вариант: `WebView + HTML5 Canvas` поверх чистого `android.app.Activity` (без AndroidX, Material и Compose).**
- **Минимальный вес APK:** нулевые внешние Gradle-зависимости (`classes.dex` < 25 КБ; `android.webkit.WebView` встроен в Android). Весь вес APK определяется только `libgnubg.so` и базами движка.
- **Отзывчивость без фризов:** методы `@JavascriptInterface` вызываются в фоновом потоке `JavaBridge`, поэтому расчёт ИИ на `2-ply` (~15–40 мс на ARM64) не блокирует рендер Canvas.
- **Модульность (<150 строк на файл):** UI в `assets/ui/` делится на компактные `index.html`, `style.css`, `board_canvas.js` (отрисовка landscape-доски, бара, дома, куба и костей с HiDPI) и `game_ui.js` (тап по шашке -> подсветка доступных пунктов из `get_legal_moves`, промежуточный Undo до завершения хода, кнопка Hint и полоса Equity).
- *(Альтернатива — чистый Kotlin `android.view.View` + `android.graphics.Canvas`: экономит ~30 МБ RAM WebView, но требует больше ручного кода для вёрстки панелей оценки, диалогов и кнопок).*

---

## 5. Пошаговый план реализации (7 этапов)

1. **Этап 1. План и каркас проекта (текущий):** создание структуры папок (`native/`, `app/`, `.github/workflows/`, `assets/`), `PLAN.md` и базового `README.md`.
2. **Этап 2. Исходники ядра и CMake:** скрипт выборки нужных C/H файлов из `gnubg-release-1.08.003`, создание `config.h`, шима `glib.h`, `gnubg_stubs.c` и `native/CMakeLists.txt`.
3. **Этап 3. Веса и базы Bearoff:** скрипт сборки host-утилит (`makeweights`, `makebearoff`) и генерации `gnubg.wd`, `gnubg_os0.bd`, `gnubg_ts0.bd` в `assets/engine/`.
4. **Этап 4. Headless C API и JNI-мост:** реализация `gnubg_api.h/.c` (7 функций API), консольного smoke-теста и JNI-обёртки `jni_bridge.c`.
5. **Этап 5. Минимальный Android-проект:** `settings.gradle`, `app/build.gradle` (NDK `arm64-v8a`, без AndroidX), `AndroidManifest.xml` (landscape), `AssetExtractor.kt`, `EngineBridge.kt` и `MainActivity.kt`.
6. **Этап 6. Сенсорный Landscape UI (HTML5 Canvas):** отрисовка доски, интерактивный ввод ходов тапами с подсветкой легальных пунктов, ход ИИ, Undo, Hint и оценка позиции.
7. **Этап 7. GitHub Actions CI (`.github/workflows/build.yml`):** облачный пайплайн — скачивание GNUbg `1.08.003`, генерация `.wd`/`.bd`, прогон Linux C smoke-теста, сборка NDK `arm64-v8a` и публикация артефакта `app-debug.apk`.
