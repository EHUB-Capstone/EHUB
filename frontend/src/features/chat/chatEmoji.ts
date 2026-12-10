/** Reactions the server accepts; keep in sync with ChatMessageRules.AllowedReactions in the backend. */
export const MESSAGE_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '👏'] as const;

export interface StickerCategory {
  key: 'popular' | 'faces' | 'reactions' | 'celebrate' | 'work' | 'love';
  stickers: readonly string[];
}

export const STICKER_CATEGORIES: readonly StickerCategory[] = [
  { key: 'popular', stickers: ['👍', '❤️', '😂', '😮', '😢', '😡', '👏', '🔥', '🎉', '✅', '🚀', '💯'] },
  { key: 'faces', stickers: ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😊', '😇', '🙂', '🙃', '😉', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😭', '😤', '🤔', '🫡', '😴'] },
  { key: 'reactions', stickers: ['👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '🤙', '👏', '🙌', '🫶', '💪', '🙏', '☝️', '👀', '💯', '✅', '❌'] },
  { key: 'celebrate', stickers: ['🎉', '🎊', '🥳', '🎂', '🎁', '🏆', '🥇', '⭐', '🌟', '✨', '🔥', '🚀', '🎈', '🍾', '🕺', '💃'] },
  { key: 'work', stickers: ['💡', '📌', '📣', '📝', '📊', '📈', '📉', '🎯', '🧠', '🔍', '⚡', '⏰', '📅', '💻', '🛠️', '📚', '✍️'] },
  { key: 'love', stickers: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💖', '💗', '💓', '💞', '💕', '💌', '🫶', '😍', '🥰'] },
];
