// Hand shapes a pose may request (pose.hands.left/right). Shared by the layered
// renderer and the broadcast sanitizer so the studio and OBS show the same hand.
// V27 adds gesture-dance shapes: heart = 单手比心, vsign = 剪刀手, thumb = 点赞,
// palm = 掌心朝前五指张开, fist = 正面握拳. Microphone hands keep using grip.
export const HAND_STYLES=Object.freeze(['neutral','open','cover','grip','point','heart','vsign','thumb','palm','fist']);
export const isHandStyle=value=>HAND_STYLES.includes(value);
