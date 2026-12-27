// The audience is in China while this machine may run on another time zone:
// greetings, night fidgets and the opening line use Beijing time.
const FORMAT=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',hour:'numeric',hourCycle:'h23'});
export const beijingHour=(date=new Date())=>Number(FORMAT.format(date))%24;
