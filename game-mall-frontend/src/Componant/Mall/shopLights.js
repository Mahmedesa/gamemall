/*
| The graphics card program of every surface is made for one exact number of lights. When a
| shop added its own lights, the browser made all of them again and the page froze at the door.
|
| So the number stays the same: the shop always has SHOP_LIGHTS point lights and one sky light,
| and while the visitor is inside, exactly as many small, far lights of the mall are off
| (four at the fountain, two at the main entrance: the ones with the `lit` prop).
| Add or remove a point light on one side only together with the other side.
*/
export const SHOP_LIGHTS = 6;
