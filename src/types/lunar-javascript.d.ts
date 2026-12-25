declare module 'lunar-javascript' {
  export class Solar {
    static fromDate(date: Date): Solar;
    getWeekInChinese(): string;
    toYmd(): string;
  }
  export class Lunar {
    static fromDate(date: Date): Lunar;
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getJieQi(): string;
    getNextJieQi(): { getName(): string; getSolar(): Solar };
  }
}
