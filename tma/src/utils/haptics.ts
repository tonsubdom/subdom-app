// src/utils/haptics.ts
//
// Тактильный отклик через Telegram WebApp HapticFeedback API. Вне Telegram
// (обычный браузер) объект просто отсутствует — optional chaining даёт
// тихий no-op, ничего не ломает. Раньше один и тот же паттерн был
// захардкожен инлайново в ProfileWidget.tsx (CentralActionButton) — вынесено
// сюда, чтобы использовать и в других местах без дублирования.

type ImpactStyle = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';
type NotificationType = 'error' | 'success' | 'warning';

interface TelegramHapticFeedback {
  impactOccurred?: (style: ImpactStyle) => void;
  notificationOccurred?: (type: NotificationType) => void;
  selectionChanged?: () => void;
}

function getHapticFeedback(): TelegramHapticFeedback | undefined {
  return (window as unknown as {
    Telegram?: { WebApp?: { HapticFeedback?: TelegramHapticFeedback } };
  }).Telegram?.WebApp?.HapticFeedback;
}

/** Короткий удар — обычные нажатия (карточки, кнопки, раскрытие виджетов). */
export function hapticImpact(style: ImpactStyle = 'light'): void {
  getHapticFeedback()?.impactOccurred?.(style);
}

/** Исход действия — успех/ошибка/предупреждение (например, результат транзакции). */
export function hapticNotification(type: NotificationType): void {
  getHapticFeedback()?.notificationOccurred?.(type);
}

/** Переключение состояния — табы, переключатели, шаги обучалки. */
export function hapticSelection(): void {
  getHapticFeedback()?.selectionChanged?.();
}
