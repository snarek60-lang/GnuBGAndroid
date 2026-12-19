# GnuBGAndroid

Минималистичный порт оригинального C-движка **GNU Backgammon (`1.08.003`)** под **Android (`arm64-v8a`)** с сенсорным landscape-интерфейсом и облачной сборкой через GitHub Actions.

Подробная архитектура, состав C-файлов ядра, стратегия упаковки баз и спецификация JNI API описаны в [PLAN.md](./PLAN.md).

## Структура проекта

- `native/` — оригинальное headless C-ядро GNUbg, легковесные шимы (`config.h`, `glib.h`), чистый C API, JNI-мост и `CMakeLists.txt`.
- `assets/` — бинарные веса нейросети (`gnubg.wd`), базы эндшпиля (`*.bd`) и файлы сенсорного HTML5 Canvas UI.
- `app/` — минимальный Android-каркас на чистом SDK (`Activity` + `WebView` + JNI без AndroidX/Compose).
- `.github/workflows/` — облачная сборка `libgnubg.so` (Android NDK `arm64-v8a`), генерация баз и выпуск `app-debug.apk`.

## Этапы разработки

- [x] **Этап 1.** Архитектурный план (`PLAN.md`), базовый `README.md` и скелет директорий проекта.
- [ ] **Этап 2.** Выборка исходников headless-ядра GNUbg `1.08.003`, создание шимов (`config.h`, `glib.h`, `gnubg_stubs.c`) и `native/CMakeLists.txt`.
- [ ] **Этап 3.** Скрипт генерации и упаковки бинарных весов `gnubg.wd` и эндшпильных баз bearoff (`gnubg_os0.bd`, `gnubg_ts0.bd`).
- [ ] **Этап 4.** Реализация чистого C API (`init`, `new_game`, `roll_dice`, `get_legal_moves`, `make_move`, `evaluate_position`, `best_move`), smoke-теста и JNI-моста.
- [ ] **Этап 5.** Минимальный Android-модуль (`Gradle`, `AndroidManifest.xml`, распаковка ассетов в `filesDir`, Kotlin `MainActivity` и `EngineBridge`).
- [ ] **Этап 6.** Сенсорный Landscape UI на `WebView + HTML5 Canvas` (интерактивная доска, подсветка легальных ходов, ИИ, Undo, Hint и оценка позиции).
- [ ] **Этап 7.** Настройка GitHub Actions (`.github/workflows/build.yml`) для автоматической сборки и публикации `app-debug.apk` (`arm64-v8a`).
