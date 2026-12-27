// "id" is the address of the project on the page (projects/#hackpad), "look" its colors in main.css.
const projects = [
  {
    id: "perdican",
    title: "Perdican",
    look: "night",
    description: "A polished and polyvalent IMU-equipped STM32 development board, designed to make your hardware prototypes fancy.",
    image: "../images/projects/perdican.webp",
    video: "../images/projects/perdican.mp4",
    demo: "https://www.youtube.com/watch?v=C2K3zAZ9T1s",
    repo: "https://github.com/gabouin/perdican",
    page: "perdican/",
    hackatime: ["APX Devboard", "perdican-V1", "perdican-v1", "perdican-firmware"],
  },
  {
    id: "pixl",
    title: "Pixl YSWS",
    look: "game",
    description: "A Hack Club-sponsored program for teens to create projects and earn prizes while playing this 2D multiplayer game. ",
    image: "../images/projects/pixl.webp",
    demo: "https://pixl.hackclub.com/",
    repo: "https://github.com/hackclub/pixl",
    page: "pixl/",
    hackatime: ["pixl", "Pixl", "Pixl-v2", "pixorpheus"],

  },
  {
    id: "rc-plane",
    title: "APX RC plane v2",
    look: "sky",
    description: "A 3D printed lightweight RC plane. 120cm wingspan, 3-axis control, 720 grams, max speed of 80km/h.",
    image: "../images/projects/rcplane1.webp",
    demo: "https://www.youtube.com/watch?v=zryhsQqn61E",
    repo: "https://github.com/Gabouin/RC-PLANE-V2",
    // page: "rcplane/", (not written yet)
    hackatime: null,
  },
  {
    id: "gabin-gay",
    title: "Gabin.gay",
    look: "flower",
    description: "The personal page you are currently on! Made in html, css and js. Lowk cute and it's not ai slop bang bang! Fun fact, the font is custom made by me.",
    image: "../images/projects/gabin-gay.webp",
    demo: "https://gabin.gay",
    repo: "https://github.com/gabouin/gabin.gay",
    hackatime: ["gabintavernier.com-v2", "website"],
  }
];

const smallProjects = [
  {
    id: "apx-usb-hub",
    title: "APX usb hub",
    description: "A 4-port usb 2.0 usb hub with per-port fault indication thanks to PTCs and LEDs.",
    image: "../images/projects/usb-hub-cut.webp",
    demo: "https://www.youtube.com/watch?v=UhorFzSv4f8",
    repo: "https://github.com/Gabouin/APX-USB-HUB",
    hackatime: ["USB HUB"],
  },
  {
    id: "hackpad",
    title: "HackPad",
    description: "A 6-keys custom macropad with backlight, an oled screen with per-key animations and a volume knob. ",
    image: "../images/projects/hackpad-cut.webp",
    demo: "https://www.youtube.com/watch?v=CXMXyju0Se0",
    repo: "https://github.com/Gabouin/hackpad",
  },
  {
    id: "apx-devboard",
    title: "APX devboard",
    description: "A cheap and tiny devboard to equip your tiniest hardware projects while having enough MCU power.",
    image: "../images/projects/devboard-cut.webp",
    demo: "https://kicanvas.org/?github=https%3A%2F%2Fgithub.com%2FGabouin%2FAPX_DEVBOARD%2Ftree%2Fmain%2Fsrc",
    repo: "https://github.com/Gabouin/APX_DEVBOARD",
    hackatime: ["RESOLUTION DEVBOARD"],
  },
  {
    id: "pixorpheus",
    title: "Pixorpheus",
    description: "A slack bot made for PIXL, it manages a help flow, answers in threads as an AI roaster, works with a ton of commands.",
    image: "../images/projects/pixo-cut.webp",
    demo: null,
    repo: "https://github.com/Gabouin/pixorpheus",
    hackatime: ["pixorpheus"],
  },
  {
    id: "fan-plane-reactor",
    title: "Fan plane reactor",
    description: "A small 3D designed fan with a plane reactor design. The fan speed is controlable with a slide potentiometer",
    image: "../images/projects/fan-plane1-cut.webp",
    demo: "https://www.youtube.com/watch?v=CXMXyju0Se0",
    repo: "https://github.com/Gabouin/fan-plane-reactor",
  },

  
]

