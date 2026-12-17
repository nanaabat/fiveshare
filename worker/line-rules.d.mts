export declare const LINE_LIMITS: Readonly<{ media: number; text: number }>;
export declare function sentences(text: string): string[];
export declare function isOneSentence(text: string): boolean;
export declare function mediaCaptionOk(text: string): boolean;
export declare function splitIntoLines(text: string, hasMedia?: boolean): string[];
