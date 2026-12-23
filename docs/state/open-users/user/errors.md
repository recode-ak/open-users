<!-- dmg-core docs gen — не править -->

# Ошибки — [Пользователи](index.md)

Связь «Перехватывает ошибку» — у экрана или действия уведомления свой ответ на этот отказ; без неё человек видит текст ошибки. Граф не знает доступности действий: отказ без перехвата может до человека не дойти — действие скрыто или недоступно (код экрана).

| Узел | Описание | Свойства | Связи |
|---|---|---|---|
| <a id="user/USER_NOT_FOUND"></a>Пользователь не найден `open-users/user/user/USER_NOT_FOUND` | Человека с таким uuid сервис не знает. | kind: not_found; payload: { uuid: string (uuid) — Идентификатор человека } | ← Отказывает ошибкой: [Сменить имя](renameUser.md), [Сменить часовой пояс](setTimeZone.md), [Сверить ник](syncNick.md) |
| <a id="user/USER_TELEGRAM_NOT_FOUND"></a>Пользователь не найден `open-users/user/user/USER_TELEGRAM_NOT_FOUND` | Человека с таким номером Telegram нет: ни одному боту он ещё не писал. Для входа это гость. | kind: not_found; payload: { telegramId: integer — Номер Telegram человека } | ← Отказывает ошибкой: [Человек по номеру Telegram](getUserByTelegramId.md) |
