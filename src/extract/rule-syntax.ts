export const characterRange = /\b(\d+)\s*(?:[-–—]|to)\s*(\d+)\s*(?:characters?|chars?)\b/i;
export const numericRange = /(?<![.\d])([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:[-–—]|\bto\b)\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))(?![.\d])/i;
export const fileCountLimit = /\b(?:up\s+to|at\s+most|max(?:imum)?(?:\s+of)?)\s*:?\s*(\d+)\s+files?\b/i;
export const fileSize = /(?:\b(?:up\s+to|at\s+most|max(?:imum)?(?:\s+of)?)\s*:?\s*)?\b(\d+(?:\.\d+)?)\s*([KMGT]i?B|bytes?)\b/i;
export const minimumAge = /\b(?:(?:you\s+)?must\s+be\s+)?(\d+)\s*\+|\b(?:at\s+least|minimum\s+age(?:\s+of)?)\s*:?\s*(\d+)\s*(?:years?\s+old|years?\b)/i;
export const internationalExample = /\+\d(?:[\d ()-]*\d)?/;
