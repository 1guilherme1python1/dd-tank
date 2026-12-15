// Canvas local coordinates: center of feet (184,304), hat top y=124.
// Both the game and pirata.html share the same layers and animation.
window.PirateArt = (() => {
  const tones = [
    ["Castanho", "#ac6c42", "#643522", "#351a18", "#e39a60"],
    ["Loiro", "#ffe894", "#e49229", "#8f3d19", "#fff8c9"],
    ["Ruivo", "#ff9760", "#cb3926", "#641330", "#ffd79a"],
    ["Azul", "#70d7ff", "#3863d2", "#20205d", "#bbfaff"],
    ["Lilás", "#f1aeff", "#9654ce", "#451f71", "#ffe2ff"],
    ["Prata", "#ffffff", "#afbcd3", "#475277", "#ffffff"],
  ];
  function create(c, selection) {
    const gear = selection.gear || {};
    // A guarda real usa a construção em escamas com emblema e metais próprios.
    const eclipse = gear.clothing === "cloth_eclipse";
    const royal = selection.outfit === 4;
    if (royal) selection = { ...selection, outfit: 1 };
    function paint(path, fill, line, width = 1) {
      if (fill) {
        c.fillStyle = fill;
        c.fill(path);
      }
      if (line) {
        c.strokeStyle = line;
        c.lineWidth = width;
        c.stroke(path);
      }
    }
    const p = (d, ...a) => paint(new Path2D(d), ...a);
    function oval(x, y, w, h, ...a) {
      let path = new Path2D();
      path.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
      paint(path, ...a);
    }
    function stops(g, colors) {
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      return g;
    }
    const grad = (a, b, ...colors) => stops(c.createLinearGradient(0, a, 0, b), colors);
    const ink = "#41241c",
      rim = "#88452f",
      skin = "#ffdbb3",
      shade = "#df9068",
      light = "#fff1d3",
      gold = "#ffce62";
    function scene(phase) {
      c.fillStyle = stops(c.createRadialGradient(191, 182, 10, 197, 194, 143), ["#915d2c", "#573017", "#24100b"]);
      c.fillRect(100, 80, 200, 250);
      for (let i = 1; i < 56; i++)
        oval(
          110 + ((i * 73) % 181),
          88 + ((i * i * 19) % 226) + 4 * Math.sin(phase + i),
          (i % 3) * 0.25 + 0.15,
          (i % 3) * 0.25 + 0.15,
          "#ffdc8840",
        );
      oval(190, 308, 72, 9, grad(299, 317, "#ad6823", "#4b2109", "#210e08"), "#8d531b", 0.7);
      oval(190, 305, 72, 9, grad(296, 314, "#ac601c", "#814312", "#4e260a"), "#ecab41", 0.75);
      softLight(184, 304, 56, 5, "#321507dd");
    }
    function softLight(x, y, w, h, color) {
      c.save();
      c.translate(x, y);
      c.scale(w, h);
      oval(0, 0, 1, 1, stops(c.createRadialGradient(0, 0, 0, 0, 0, 1), [color, color.slice(0, 7) + "00"]));
      c.restore();
    }
    // Keep the hips anchored. The supporting foot travels back along the ground
    // while the other leg bends and swings forward, including its armor.
    function stride(side, phase, amount) {
      if (!amount) return;
      const lift = Math.max(0, side * Math.cos(phase));
      const reach = side * (14 + 15 * Math.sin(phase)) * amount;
      c.translate(0, 267);
      c.transform(1, 0, reach / 37, 1 - 0.29 * amount * lift, 0, 0);
      c.translate(0, -267);
    }
    function legs(phase, amount) {
      const outline = "#53291e";
      const base = grad(267, 304, "#bd654a", "#ec996d", "#ffb483", "#da835f");
      const glow = grad(271, 302, "#ffc699", "#ffe1b9", "#ffce9e");
      c.save();
      stride(-1, phase, amount);
      p(
        "M186 269L198 263C202 267 209 274 208 280C207 284 205 288 206 292C207 295 214 294 215 299Q216 303 211 303H199Q194 303 195 299C196 294 196 289 195 284Q189 278 186 269Z",
        base,
        outline,
        1.5,
      );
      p(
        "M190 271L198 266Q210 278 206 281Q202 284 197 280Q192 277 190 271M197 282Q202 285 206 281C204 287 203 291 205 294Q207 296 212 297Q217 301 210 301H199Q196 301 198 297Q200 291 197 283",
        glow,
      );
      p("M188 270L198 264L202 269Q197 271 193 278Z", "#aa503c63");
      p("M200 273Q204 276 204 278M202 286L201 291M207 297Q209 297 211 298", null, light, 1.25);
      p("M211 302q-.5 -1.6 .5 -2.3M208.5 302q-.4 -1.2 .3 -1.7", null, "#bd6d50", 0.6);
      c.restore();
      c.save();
      stride(1, phase, amount);
      p(
        "M168 264L182 271Q180 278 174 284C171 289 169 293 169 298Q170 304 165 304H154Q149 304 151 299Q152 297 156 295C159 293 159 288 161 282Q161.5 279 162 276Z",
        base,
        outline,
        1.5,
      );
      p(
        "M168 267L179 272Q177 278 173 282Q167 284 163 280Q164 274 168 267M163 282Q166 285 172 283C169 289 167 294 167 298Q168 302 164 302H154Q150 301 154 298C161 295 160 290 163 283",
        glow,
      );
      p("M163 274L168 265L181 271L178 276Q170 273 163 274", "#aa503c63");
      p("M165 279Q165 277 167 275M164 287L162 292M155 299L159 297", null, light, 1.3);
      p("M154 303q-.3 -1.4 .5 -2M157 303q-.4 -1.7 .6 -2.5M160.5 303q-.3 -1.8 .5 -2.5", null, "#bd6d50", 0.65);
      c.restore();
    }
    function body() {
      p(
        "M176 218H192L193 225Q204 227 201 237L196 244L197 257Q183 262 167 257L169 243L165 235Q165 227 175 225Z",
        shade,
        ink,
        1.4,
      );
      p(
        "M170 229Q183 233 194 226Q202 229 199 235Q193 244 194 255Q183 258 171 254L173 245Z",
        grad(227, 256, "#f8b484", "#ffe1bc", "#ffcc9d"),
      );
      p("M170 243Q181 245 193 241Q188 248 171 250Z", "#c572494d");
      p("M183 249q1 .9 2 0", null, "#cc7955", 0.8);
      if (!selection.outfit) {
        p(
          "M167 252Q182 255 197 252L202 267Q195 269 189 275L182 271L177 275Q171 270 161 268Z",
          grad(252, 275, "#99a6c2", "#ffffff", "#d1dcf1"),
          ink,
          1.4,
        );
        p("M166 256Q182 260 198 256L197 252Q183 255 167 252Z", "#c4d3ed", "#8b99b4", 0.8);
        p("M168 254Q182 257 196 254", null, "#fff", 1.15);
        p("M182 271Q180 268 176 267L184 269Q185 266 189 265L186 270L190 273Z", "#bbcce4");
        p("M163 266Q171 267 177 273M190 273Q195 268 200 266", null, "#899bb9", 0.95);
        p("M170 260L168 264M194 260L196 264", null, "#fff", 1.4);
      }
    }
    function prop(phase, rotation = 0) {
      const supportY = gear.weapon === "boomerang_gold" ? -9 : gear.weapon === "plunger_fun" ? -3 : 0;
      // O pulso é o pivô comum do objeto e da mão de apoio.
      c.save();
      pivot(192, 243, rotation);
      c.translate(0, supportY);
      p("M197 237Q196 254 208 253Q218 254 226 244L221 237L205 244Z", shade, ink, 1.45);
      p("M202 245Q204 255 218 248L223 240Z", skin);
      if (selection.outfit) farBracer();
      c.restore();
      nearArm(phase);
      c.save();
      pivot(192, 243, rotation);
      drawProp();
      c.translate(0, supportY);
      supportingHand();
      c.restore();
      curledFingers();
      if (selection.outfit) bracer();
    }
    function headwear() {
      if (gear.hat === "hat_lotus") {
        p(
          "M143 157Q183 179 223 155L219 169Q182 186 148 170Z",
          grad(157, 178, "#fff9c9", "#c5812e", "#fff6da"),
          edge,
          1.6,
        );
        for (const a of [-1.12, 1.12, -0.56, 0.56, 0]) {
          c.save();
          c.translate(188, 173);
          c.rotate(a);
          p("M0 0Q-16 -11 0 -35Q16 -11 0 0", grad(-35, 0, "#fff8ec", "#ff9fc6", "#ae145f"), edge, 1.25);
          p("M0 -30L-3 -14L0 -5", null, "#fff4e8", 1.6);
          c.restore();
        }
        oval(188, 172, 7, 6, "#ffa01c", edge, 1.4);
        oval(186, 170, 3, 2, "#fffbda");
      } else if (gear.hat === "hat_moon") {
        const silver = grad(143, 177, "#bacbff", "#ffffff", "#6c65a6", "#e7fbff");
        p("M145 156Q165 170 190 161Q213 158 224 143L219 165Q207 174 190 179Q160 178 148 169Z", silver, edge, 2);
        p("M149 161Q186 183 221 152L217 162Q191 183 151 167Z", "#51379f", edge, 0.9);
        p("M192 137C171 150 182 176 203 165Q212 160 211 148Q206 159 196 157Q185 154 192 137Z", silver, edge, 1.7);
        p("M199 138L201 145L208 147L201 149L199 155L197 149L191 147L197 145Z", gold, edge, 1);
        p("M192 165L201 171L193 185L184 172Z", grad(165, 184, "#ffffff", "#56ccff", "#4c159d"), edge, 1.5);
        p("M193 167L187 172L193 180Z", "#c2ffff");
        for (const [x, y] of [
          [158, 168],
          [174, 172],
          [211, 164],
        ])
          oval(x, y, 2.6, 2.6, "#79eaff", edge, 1);
      } else if (gear.hat === "hat_crown") {
        p(
          "M153 169L147 140L166 151L181 127L195 148L217 132L213 164Q182 158 153 169Z",
          grad(130, 169, "#fff993", "#ffaf0c", "#a34115", "#ffde4d"),
          edge,
          1.8,
        );
        p(
          "M154 164L152 150L168 157L181 137L194 154L211 142L209 158Q185 154 154 164Z",
          grad(135, 164, "#ffffbe", "#ffe774", "#bb5016"),
        );
        p(
          "M153 163Q181 153 214 158L214 166Q187 161 154 171Z",
          grad(157, 171, "#fce63c", "#b35219", "#ffed78"),
          edge,
          1.25,
        );
        for (const [x, y] of [
          [147, 140],
          [181, 127],
          [217, 132],
        ])
          oval(x, y, 3.8, 3.8, grad(y - 4, y + 4, "#ffffc0", "#ffcd25", "#a13b16"), edge);
        p("M175 151L182 141L190 150L183 161Z", grad(142, 161, "#fff", "#ff1f50", "#670336"), "#833713", 1.25);
        p("M179 151L182 146", null, "white", 1.6);
        for (const x of [162, 201]) oval(x, x === 162 ? 166 : 162, 2.6, 2.6, "#21d6ff", edge);
      } else if (gear.hat === "hat_aviator") {
        p(
          "M144 193Q127 131 179 128Q224 121 228 169L224 185L211 166Q181 163 159 175L156 196Z",
          grad(128, 191, "#d58140", "#934525", "#3c1d18"),
          edge,
          2,
        );
        p("M171 129Q159 146 167 170M186 129Q201 144 200 166", null, "#ffcd72", 1.6);
        p("M140 158L223 149L226 158L141 168Z", "#312233", edge);
        for (const [x, y] of [
          [168, 156],
          [203, 152],
        ]) {
          oval(x, y, 17, 14, grad(y - 14, y + 14, "#fff7c0", "#b55924", "#ffdc61"), edge, 1.6);
          oval(x, y, 13, 10, grad(y - 10, y + 10, "#163253", "#238dc1", "#a7ffff"), edge, 1.4);
          p("M" + (x - 8) + " " + (y + 1) + "l6 -6m0 7l5 -5", null, "#fff9", 2.3);
        }
        oval(149, 182, 8, 11, "#78321a", edge, 1.7);
        oval(149, 182, 4, 6, gold, edge);
      } else hat();
    }
    function glasses(profile = false) {
      const stars = gear.glasses === "glasses_star";
      p(profile ? "M158 201L172 199" : "M161 196L172 199M191 199Q194 196 198 199M214 197L218 194", null, edge, 2.4);
      for (const [x, y] of [
        [181, 201],
        [207, 199],
      ]) {
        c.save();
        if (profile && x === 207) {
          c.restore();
          continue;
        }
        c.translate(x, y);
        if (x === 207) c.scale(0.86, 1);
        if (gear.glasses === "glasses_sunset") {
          const lens = "M-12 -3L-6 -10H6L12 -3L8 8L0 11L-8 8Z";
          p(lens, grad(-9, 10, "#632075cb", "#ee325eb0", "#ffbf35ba"), edge, 3.4);
          p(lens, null, gold, 1.65);
          p("M-8 0L-2 -7M-5 2L-2 -1M1 5H7", null, "#ffefda", 1.4);
          c.restore();
          continue;
        }
        if (gear.glasses === "glasses_tide") {
          oval(0, 0, 11, 10, grad(-10, 10, "#9fffff88", "#0bbaa689", "#0a4179ba"), edge, 3.2);
          oval(0, 0, 10.7, 9.8, null, "#75ffef", 1.5);
          p("M-8 3Q-5 0 0 4T9 3", null, "#d1fcff", 1.2);
          oval(-4, -4, 2.5, 1.4, "#fff");
          oval(7, -7, 2, 2, gold, edge, 0.8);
          c.restore();
          continue;
        }
        const d = stars
          ? "M0 -13L4 -5L13 -4L7 3L8 11L0 7L-8 11L-7 3L-13 -4L-4 -5Z"
          : "M-11 -7Q0 -10 11 -7L10 4Q8 11 -2 10Q-11 10 -11 0Z";
        p(d, stars ? "#f3961055" : "#16375899", edge, 3);
        p(d, null, stars ? gold : "#7bc2ef", 1.35);
        p("M-7 0l4 -4m-1 6l3 -3", null, "#ebfcff", 1.2);
        c.restore();
      }
    }
    function wings(phase, onlySide = 0) {
      for (const side of [-1, 1]) {
        if (onlySide && side !== onlySide) continue;
        c.save();
        c.translate(183, 240);
        c.scale(side, 1);
        c.rotate(0.12 * Math.cos(phase * 2));
        if (gear.wings === "wings_bamboo") {
          for (const angle of [-0.74, -0.36, 0.02, 0.46]) {
            c.save();
            c.translate(12, 0);
            c.rotate(angle);
            p("M0 4Q10 -19 67 -15Q43 10 0 4Z", grad(-15, 5, "#ceff89", "#30ca89", "#075947"), edge, 1.6);
            p("M1 4Q35 -2 60 -13M24 -1L34 -10M37 -5L46 -3", null, "#ffe480", 1.25);
            c.restore();
          }
          oval(20, -1, 6, 7, "#44eae0", gold, 2);
        } else if (gear.wings === "wings_phoenix") {
          p(
            "M10 5Q56 -10 69 -52Q79 -36 67 -14L81 -28Q80 -9 62 2L74 0Q65 15 42 12Q48 17 53 18Q25 22 10 5Z",
            grad(-48, 18, "#fff883", "#ff8f1b", "#c51a35", "#6a153f"),
            edge,
            1.8,
          );
          p(
            "M24 6Q61 -11 69 -41Q65 -14 47 -4L72 -16Q59 1 39 5L59 6Q38 14 24 6Z",
            grad(-28, 12, "#fff", "#ffdf51", "#ff6820"),
          );
          p("M19 7Q35 4 46 -12L43 -2L51 -4Q38 13 19 7Z", "#fff6a0", "#9e341a", 1.1);
          oval(29, 6, 5, 4, "#fc3b12", gold, 1.8);
          twinkle(61, -21, 3 + Math.sin(phase * 3), "#fff4af");
        } else if (gear.wings === "wings_moth") {
          p(
            "M19 6Q31 -35 74 -43Q86 -23 55 -4Q79 7 53 29L49 19Q26 21 19 6Z",
            grad(-40, 23, "#90faff", "#8078ed", "#4e228f", "#221a5e"),
            edge,
            2,
          );
          p("M24 3Q47 -7 70 -37M28 4L55 -4M26 6L50 17M37 -4L39 -24", null, "#392467", 1.6);
          p("M36 -13Q47 -29 67 -36Q43 -13 36 -13ZM35 6Q58 -3 59 6L52 14Z", "#81f6fa");
          for (const [x, y, r] of [
            [61, -21, 6],
            [68, -29, 2],
            [55, -14, 2],
            [49, 8, 4],
          ]) {
            oval(x, y, r, r, "#341360", "#fff8b2", 1.4);
            oval(x - 1, y - 1, r * 0.45, r * 0.45, "#f0acff");
          }
        } else {
          p(
            "M9 5C38 3 64 -12 76 -45Q84 -31 72 -12L79 -17Q75 1 58 6L65 7Q54 19 36 15Q23 22 9 5Z",
            grad(-35, 18, "#fff", "#cde8ff", "#6d8ad5"),
            edge,
            1.55,
          );
          p("M30 4Q64 -10 75 -39Q71 -14 48 -3L72 -13Q63 -1 45 4L59 6Q43 11 30 4", "#fffefa");
          p("M18 3Q45 1 53 -16Q51 -4 43 0L50 0Q40 11 18 8Z", "#f7ffff", "#8bb9e7");
          oval(28, 8, 5, 5, "#58dbfa", gold, 1.5);
        }
        c.restore();
      }
    }
    function charm() {
      if (gear.offhand === "offhand_lantern") {
        oval(0, -8, 3, 4, null, gold, 1.4);
        oval(0, 0, 10, 9, grad(-9, 9, "#ba1231", "#ffae39", "#cd1126"), edge, 1);
        oval(0, 0, 5, 9, null, "#a6321a", 1);
        p("M-6 -10H6V-7H-6ZM-6 7H6V9H-6Z", gold, edge, 1);
        p("M0 -6L3 0L0 5L-3 0Z", "#ffffac");
        p("M0 9V12", null, gold, 2);
      } else if (gear.offhand === "offhand_compass") {
        oval(0, -9, 2.5, 2.5, null, gold, 1.3);
        oval(0, 0, 10, 10, grad(-10, 10, "#ffefab", "#b45910", "#ffe19d"), edge, 1.4);
        oval(0, 0, 7.8, 7.8, "#173763", edge);
        p("M-7 0H7M0 -7V7", null, gold, 0.8);
        p("M5 -7L2 2L-5 7L-2 -2Z", "#fff8d5", edge, 0.7);
        p("M5 -7L2 2L-2 -2Z", "#ff5045");
        oval(0, 0, 1.3, 1.3, gold, edge, 0.5);
      } else if (gear.offhand === "offhand_shield") {
        p("M-9 -6L0 -10L9 -6Q10 5 0 11Q-10 5 -9 -6Z", grad(-9, 10, "#ffecad", "#c65317", "#ffca47"), edge, 1.4);
        p("M-6 -4L0 -7L6 -4Q6 3 0 7Q-6 3 -6 -4", grad(-6, 8, "#72efff", "#256eda", "#14165b"), edge);
        p("M0 -5V5L-3 0Z", "white");
      } else {
        oval(0, -8, 7, 2, null, edge, 3);
        oval(0, -8, 7, 2, null, gold, 1.7);
        p("M0 7Q-10 5 -11 -4L-5 -1L0 -5L5 -1L11 -4Q10 5 0 7Z", "white", edge, 1.3);
        p("M0 -5L5 0L0 10L-5 0Z", grad(-5, 10, "white", "#0ce1de", "#1683b0"), "#be7c16", 1.3);
      }
    }
    function ring() {
      const band = grad(-4, 10, "#ffe771", "#fff5c1", "#e1981e", "#a54c0d", "#ffe782");
      oval(0, 2, 6.7, 6.5, null, edge, 4.8);
      oval(0, 2, 6.7, 6.5, null, band, 3.3);
      p("M-7 1Q-8 5 -4 7M6 1L6 3", null, "#fff8bd", 0.85);
      p("M-8 0L-10 -6L-4 -4L0 -8L4 -4L10 -6L8 0L0 2Z", band, edge, 1);
      if (gear.ring === "ring_frost") {
        p(
          "M0 -11L3 -8L9 -9L6 -4L9 0L3 -1L0 3L-3 -1L-9 0L-6 -4L-9 -9L-3 -8Z",
          grad(-10, 2, "#fff", "#58daff", "#3531bd"),
          edge,
          1.1,
        );
        p("M0 -9V1M-6 -7L6 -2M-6 -2L6 -7", null, "white", 1.3);
        return;
      } else if (gear.ring === "ring_ruby") {
        p("M-7 -6L-4 -10H4L7 -6L0 1Z", grad(-10, 1, "#ffb6c2", "#ff164c", "#840434"), edge, 1.15);
        p("M-6 -6L-3 -9L-1 -6L0 0Z", "#ff607b");
        p("M0 0L3 -6L6 -6Z", "#930438");
        p("M-3 -6L0 -9L3 -6L0 -1Z", "#ff0647");
        p("M-4 -8L-1 -8L-2 -6L-5 -6Z", "#fff");
        return;
      }
      if (gear.ring === "ring_jade") {
        p("M-9 -3Q-6 -6 0 -5Q6 -6 9 -3L4 1L0 -2L-4 1Z", "#27916b", edge, 1);
        p("M-6 -8L0 -11L6 -8L5 -3L0 0L-5 -3Z", grad(-11, 0, "#eaffab", "#19f4aa", "#0b4034"), edge, 1.3);
        p("M-4 -7L0 -9L4 -7L0 -3Z", "#cdffca");
        return;
      }
      p("M0 0C-12 -6 -4 -13 0 -8C4 -13 12 -6 0 0Z", grad(-10, 0, "#fff", "#eb48db", "#670525"), edge, 1.2);
      oval(-2, -7, 1, 1, "white");
    }
    function accessories() {
      if (gear.offhand) {
        c.save();
        c.translate(166, 232);
        c.scale(0.78, 0.78);
        charm();
        c.restore();
      }
      if (gear.ring) {
        c.save();
        c.translate(193, 244);
        c.scale(0.34, 0.34);
        ring();
        c.restore();
      }
    }
    function drawProp() {
      c.save();
      c.lineJoin = c.lineCap = "round";
      if (gear.weapon === "weapon_pearl") {
        p("M182 241Q199 224 225 227L252 236L193 251Z", grad(228, 251, "#8afef6", "#29639e", "#342265"), edge, 1.6);
        for (const angle of [-1, -0.54, 0, 0.54, 1]) {
          c.save();
          c.translate(230, 241);
          c.rotate(angle);
          p("M0 0Q-19 -26 0 -34Q18 -26 0 0", grad(-34, 0, "#ffe1fe", "#e58bd0", "#7e438d"), edge, 1.3);
          p("M0 -31V-9", null, "#fff0c6", 1.6);
          c.restore();
        }
        oval(230, 232, 12, 12, grad(220, 244, "white", "#8cfff8", "#4760bf"), gold, 2);
        oval(227, 227, 4, 3, "white");
      } else if (gear.weapon === "plunger_fun") {
        p("M184 242L242 225L245 234L188 251Z", grad(230, 245, "#934c18", "#ffe992", "#995023"), edge, 1.5);
        p(
          "M236 230Q235 216 252 210L260 243Q245 246 236 230Z",
          grad(210, 241, "#ff9972", "#df1e31", "#610b36"),
          edge,
          1.65,
        );
        p("M250 211L255 207L265 243L259 245Z", "#ed263c", edge, 1.4);
        p("M240 222l6 -6", null, "#ffceb2", 2);
      } else if (gear.weapon === "boomerang_gold") {
        p(
          "M184 246Q212 223 241 209Q251 205 255 213L264 262Q258 265 252 255L237 226L194 250Z",
          grad(209, 255, "#ffe397", "#eb7809", "#ffe65d", "#a63d0b"),
          edge,
          2,
        );
        p("M201 236L236 217L246 218L258 252L237 226Z", "#a84919");
        oval(243, 217, 6, 6, "#1f85df", edge, 1.2);
        oval(242, 215, 2.4, 2, "#d7ffff");
      } else if (gear.weapon === "bazooka_dragon") {
        p(
          "M183 242L204 220L250 217L261 226L260 244L219 241L196 251Z",
          grad(218, 246, "#ffaf52", "#c31c1c", "#521034"),
          edge,
          1.8,
        );
        p(
          "M218 229L205 214L228 222L242 208L238 227L251 221L241 241L223 240Z",
          grad(213, 240, "#fff198", "#ff7423", "#ac1626"),
          edge,
          1.6,
        );
        p("M223 227L237 224L231 232Z", "#40fdf0", edge, 1.5);
        oval(256, 231, 7, 15, gold, edge, 2);
        oval(258, 231, 4, 10, "#542043", edge);
      } else classicProp();
      c.restore();
    }
    function icon(slot) {
      c.save();
      c.resetTransform();
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.lineJoin = c.lineCap = "round";
      const fit = (x, y, size) => {
        const z = c.canvas.width / size;
        c.setTransform(z, 0, 0, z, c.canvas.width / 2 - x * z, c.canvas.height / 2 - y * z);
      };
      switch (slot) {
        case "clothing":
          fit(181, 244, 77);
          cuirass();
          waistArmor();
          pauldron();
          break;
        case "hat":
          fit(185, 155, 112);
          headwear();
          break;
        case "hair":
          fit(183, 174, 110);
          hairLayer(false);
          c.globalCompositeOperation = "destination-out";
          oval(187, 199, 28, 25, "black");
          c.globalCompositeOperation = "source-over";
          hairLayer(true);
          break;
        case "glasses":
          fit(190, 200, 62);
          glasses();
          break;
        case "wings":
          fit(183, 228, 166);
          wings(0);
          break;
        case "offhand":
          fit(0, 0, 26);
          charm();
          break;
        case "ring":
          fit(0, -1, 24);
          ring();
          break;
        case "weapon":
          fit(224, 233, 94);
          drawProp();
          break;
      }
      c.restore();
    }
    function classicProp() {
      const steel = grad(222, 242, "#28212a", "#a7b6c2", "#384351", "#15151c", "#535160");
      const brass = grad(222, 242, "#693417", "#ffda78", "#95501c", "#4b2413", "#da9043");
      p(
        "M183 241Q195 222 220 224L258 224L258 240L219 240Q205 239 201 251L189 249Z",
        grad(224, 251, "#a7602a", "#492415", "#8d4123"),
        ink,
        1.8,
      );
      p("M205 229H252V239H207Z", steel, ink);
      p("M215 224H258V233H215Z", steel, ink);
      for (const x of [217, 229, 237, 249, 256]) p("M" + x + " 223h3v18h-3Z", x < 240 ? brass : steel, "#271819", 0.75);
      oval(259, 232, 2.6, 9, "#23212a", "#88756a");
      oval(259.5, 232, 1.3, 6, "#100e14");
      p("M209 230L206 224L211 222L215 229L223 230L219 236L205 235Z", brass, ink);
      oval(212, 232, 2, 2, gold, ink);
      p("M240 227h8M223 227h4M251 225v5", null, "#fef3cc", 0.9);
      p("M204 244Q209 250 217 240", null, "#d69139", 1.5);
    }
    function supportingHand() {
      // Keep the wrist and palm on the same moving layer.
      softLight(226, 239, 12, 5, "#160a09db");
      p(
        "M215 244C217 240 217 235 222 236Q225 231 227 235Q232 233 231 238C235 236 236 240 233 244Q229 250 221 251L211 253",
        grad(234, 253, "#ffca95", "#ffe4bf", "#dc8159"),
        ink,
        1.45,
      );
      c.save();
      if (selection.outfit) {
        c.clip(new Path2D("M211 240L215 253H240V230H211Z"));
      }
      p("M206 249Q214 248 219 241Q225 246 232 243Q229 248 221 249L210 251Q207 251 206 249Z", skin);
      p("M215 246Q220 246 222 244Q225 247 231 244Q226 250 218 249Z", "#ffbb8e");
      p("M223 236Q221 239 221.5 242M228 235Q226 238 226 242M232 238Q231 239 230 243", null, "#ae553d", 0.92);
      p("M218 241Q218 239 220 238M223 239Q223 237 224.5 236M228 239L229 237M231.5 241L233 239.8", null, light, 1.5);
      p("M216 248Q217 248 218 249M222 246Q226 247 228 245", null, "#cf7551", 0.72);
      c.restore();
    }
    // O cotovelo fica atrás do peito e a mão repousa sobre a lateral do cinto.
    function restingElbow() {
      p(
        "M192 228Q199 224 205 230L218 242Q222 247 217 251L205 258L200 250L209 245L197 238Z",
        grad(228, 256, skin, "#f4ac7b", "#b85b42"),
        ink,
        1.55,
      );
      p("M200 228Q205 231 215 242Q218 245 216 247L212 245L202 236Z", skin);
      p("M206 233L214 242", null, light, 1.3);
    }
    function restingHand() {
      p("M211 251Q204 259 200 261L195 258L196 252L203 248Z", "#3f190955");
      p(
        "M208 247Q205 245 201 247L197 250Q194 253 197 254Q195 257 199 257Q200 260 203 258L211 253Z",
        grad(247, 259, light, skin, shade),
        ink,
        1.25,
      );
      p("M197 254L201 251M199 257L203 254", null, rim, 0.85);
      p("M205 248Q202 246 198 249Q196 251 199 252L203 251", skin, rim, 0.95);
      if (selection.outfit) {
        plate("M202 245L212 240L220 248L211 257L205 253Z", 203, 240, 17, 17, 1.25);
        p("M206 246L215 252", null, metals[selection.outfit][3], 1.3);
        jewel(211, 248, 3.1);
      } else {
        p("M205 246L212 243Q220 244 216 250L207 255Z", grad(243, 255, skin, shade));
        p("M205 246L211 243M207 255L216 250", null, ink, 1.3);
      }
    }

    function restingArm(phase, adorn = true) {
      c.save();
      pivot(167, 232, 0.05 * Math.sin(phase - 0.8) + 0.024 * Math.sin(phase * 2));
      // A linha externa vai do ombro aos nós dos dedos, sem emenda no pulso.
      p(
        "M174 232Q173 225 165 228C159 230 156 241 154 245Q151 250 151 257Q146 262 149 268Q150 271 153 270Q155 273 158 271Q162 272 163 268Q165 267 164 263L161 257Q162 251 166 246Q172 240 174 232Z",
        grad(228, 272, skin, "#f8b681", "#ffd5a6", "#db825d"),
        ink,
        1.55,
      );
      p(
        "M169 230Q162 226 156 246Q153 250 153 257L158 258Q159 252 163 246Q168 240 169 230Z",
        grad(229, 258, light, skin, "#ffdeb7"),
      );
      p("M155 250Q155 244 161 235M155 257L155 254", null, light, 1.65);
      p("M154 245Q157 247 161 246", null, "#da8d67", 0.95);
      p(
        "M151 259Q155 256 160 259L162 265Q161 269 158 269L152 268Q147 266 151 259Z",
        grad(257, 269, skin, light, "#ffbb86"),
      );
      p("M153 270Q151 268 152 266M158 271Q155 270 156 267M162 269Q159 269 159 266", null, rim, 0.9);
      p(
        "M160 259Q165 261 165 265Q165 268 162 267L159 264Q157 263 156 264",
        grad(259, 268, light, skin, shade),
        ink,
        1.1,
      );
      p("M161 262L163 264M150 264L151 262", null, light, 1.35);
      if (selection.outfit) {
        const [, , low, trim] = metals[selection.outfit];
        p("M154 237L169 242L162 259L150 256Z", low, edge, 1.2);
        plate("M152 242Q160 242 168 247L162 259L154 260L148 255Z", 149, 241, 18, 19, 1.25);
        p("M151 253L156 257L163 256M153 245L164 249", null, trim, 1.35);
        jewel(157, 251, 3.8);
        pauldron();
        if (selection.effects) twinkle(166, 227, 4 * Math.max(0, Math.sin(3 * phase)), metals[selection.outfit][0]);
      }
      if (adorn && gear.offhand) {
        c.save();
        c.translate(157, 250);
        c.rotate(0.22);
        c.scale(0.82, 0.82);
        charm();
        c.restore();
      }
      if (adorn && gear.ring) {
        c.save();
        c.translate(154.8, 266);
        c.scale(0.31, 0.31);
        ring();
        c.restore();
      }
      c.restore();
    }
    function nearArm(phase) {
      // Shoulder behind the forearm
      p(
        "M180 231Q173 222 165 232C160 238 155 248 164 252Q171 255 179 244L183 237",
        grad(226, 251, "#ffe1b8", "#ffca98", "#d87c59"),
        ink,
        1.45,
      );
      p("M165 236Q169 228 175 230", null, light, 1.8);
      if (selection.outfit) {
        pauldron();
        if (selection.effects) twinkle(166, 228, 5 * Math.max(0, Math.sin(3 * phase)), metals[selection.outfit][0]);
      }
      softLight(193, 241, 14, 9, "#240b09e0");
      softLight(180, 247, 12, 5, "#58200e77");
      // The thumb and the palm pass behind the prop.
      p(
        "M165 241Q175 241 183 237Q186 234 190 234L194 238L202 244L196 251Q190 254 183 249Q170 255 164 253Q157 251 159 244",
        grad(232, 254, "#ffeac5", "#ffcd99", "#d77754"),
        ink,
        1.45,
      );
      p("M161 243Q175 243 185 237L193 235L189 241L195 249Q190 251 183 246Q159 256 161 243", skin);
      p("M164 245Q171 246 178 243", null, light, 1.5);
    }
    function curledFingers() {
      p(
        "M182 237Q187 231 191 230Q194 229 196 231Q197 233 194 234Q190 234 184 240",
        grad(230, 239, "#ffebc9", "#ffcf9e", "#e18760"),
        "#63301d",
        1.04,
      );
      p("M187 234Q190 231 193 231.5", null, light, 1.1);
      // Only the visible ends of the fingers cross the silhouette.
      const fingers =
        "M182 244Q184 240 188 238C190 237 192 238 192 240C194 236 198 237 197.5 240C201 239 202 242 200 244C203 245 201 248 199 249Q193 254 186 250L181 247";
      c.save();
      c.clip(new Path2D("M183 241Q195 222 220 224V240Q205 239 201 251L189 249Z"));
      c.translate(0.35, -0.8);
      p(fingers, "#230f0aab", "#2b0e0855", 1.4);
      c.restore();
      p(fingers, grad(237, 252, "#ffe4bd", "#ffce9d", "#d68059"));
      p(
        "M183 243Q184 240 188 238C190 237 192 238 192 240C194 236 198 237 197.5 240C201 239 202 242 200 244C203 245 201 248 199 249Q194 253 189 251.5",
        null,
        ink,
        1.28,
      );
      p("M182 244Q185 239 190 239L186 244Q187 248 193 249Q189 251 182 247Z", skin);
      p(
        "M192 240Q188 241 188 245Q189 243 192 242L194 239ZM197.5 240Q193 241 192 247Q194 244 197 243ZM200 244Q197 244 195 248Q198 246 200 246Z",
        "#db805a",
      );
      p("M192 240Q189 242 188 244M197.5 240Q194 242 193 245M200 244Q198 244 196 247", null, "#a74b35", 0.82);
      p("M185.5 242L188.5 239.8M191.5 243Q193 240 195 239.5M196 244L199 242M198.5 247l1 -.8", null, light, 1.22);
      p("M184 246Q185 248 188 248M190 245l1 1M194 247l.6 .5", null, "#ca704c", 0.62);
    }
    // Shared enamel, edge and gem colors for each set.
    const metals = [
      null,
      ["#ff9980", "#ce3831", "#65152b", "#ffcf63", "#ff692e"],
      ["#91e5ff", "#3676cd", "#142f70", "#e5f5ff", "#35e4ff"],
      ["#89fac1", "#198774", "#103a41", "#ffda78", "#78ff7f"],
    ];
    if (gear.clothing === "cloth_koi") metals[3] = ["#ffecc3", "#ff7844", "#12365b", "#fff5ca", "#10e4ee"];
    if (eclipse) metals[2] = ["#aaa1cf", "#413958", "#17132c", "#ffb360", "#ff7229"];
    if (royal) metals[1] = ["#f3a6ff", "#903bc5", "#301555", "#ffdf7c", "#fe93fc"];
    const edge = "#211622";
    function enamel(y, h) {
      const [hi, mid, low] = metals[selection.outfit];
      return grad(y, y + h, hi, mid, low, mid, low);
    }
    function jewel(x, y, r) {
      const [, , low, trim, gem] = metals[selection.outfit];
      c.save();
      c.translate(x, y);
      c.scale(r, r);
      p("M0 -1L1 0L0 1L-1 0Z", low, edge, 0.48);
      p("M0 -1L1 0L0 1L-1 0Z", grad(-1, 1, "#fff", gem, low), trim, 0.25);
      p("M0 -.8L0 .1L-.65 0Z", "#fff9");
      c.restore();
    }
    function metal(x, y, w, h) {
      const [hi, mid, low] = metals[selection.outfit];
      const g = c.createLinearGradient(x, y, x + w * 0.4, y + h);
      for (const [at, color] of [
        [0, low],
        [0.21, mid],
        [0.32, hi],
        [0.39, "#fff6dc"],
        [0.42, hi],
        [0.57, mid],
        [0.85, low],
        [1, mid],
      ]) {
        g.addColorStop(at, color);
      }
      return g;
    }
    function border(y, h) {
      return selection.outfit === 2
        ? grad(y, y + h, "#ffffff", "#d8fdff", "#6493c9", "#ecffff", "#678cc8")
        : grad(y, y + h, "#fff7b6", "#ffc657", "#ac5623", "#ffed92", "#ce7227");
    }
    function plate(d, x, y, w, h, bevel = 1) {
      const path = new Path2D(d);
      paint(path, metals[selection.outfit][2], edge, bevel + 1.65);
      c.save();
      c.clip(path);
      paint(path, metal(x, y, w, h), border(y, h), bevel * 2);
      c.restore();
    }
    function ice(x, y, angle, w, h) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.scale(w, h);
      p("M0 0L-.53 -.48L0 -1L.49 -.44Z", grad(-1, 0, "#eaffff", "#3de3ff", "#16479d"), "#132555", 0.115);
      p("M0 -1L-.53 -.48L-.09 -.36Z", "#edffff");
      p("M0 -1L-.09 -.36L.49 -.44Z", "#80ecff");
      p("M-.09 -.36L0 0L.49 -.44Z", "#298dd9");
      c.restore();
    }
    function leaf(x, y, angle, w, h) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.scale(w, h);
      p("M0 0Q-.85 -.32 .14 -1Q.95 -.17 0 0Z", grad(-1, 0, "#f5ffb9", "#3ddd96", "#007063"), "#12252a", 0.15);
      p("M0 0Q-.85 -.32 .14 -1Q-.16 -.55 0 0", grad(-1, 0, "#fffbb3", "#88e78c", "#109277"));
      p("M0 0Q.04 -.18 .14 -1Q.19 -.35 .15 -.09Z", "#ffde77");
      c.restore();
    }
    function pauldron(far = false) {
      const n = selection.outfit;
      const [hi, mid, low, trim] = metals[n];
      c.save();
      if (far) c.transform(-0.86, 0, 0, 0.9, 340, 22);
      plate("M160 230L175 232L168 244L155 241Z", 155, 230, 13, 14);
      if (eclipse) {
        plate("M151 236L147 217L156 223L163 214L179 230L173 240Z", 148, 215, 26, 24, 1.5);
        p("M150 223L159 232L165 220L176 233", null, trim, 1.3);
        crest(163, 230, 1.08);
      } else if (royal) {
        plate("M151 235L154 221L161 226L168 215L174 226L179 224L180 234L169 240Z", 154, 218, 22, 21, 1.6);
        p("M154 230L166 235L176 230L167 232Z", trim);
        jewel(167, 228, 5);
      } else if (n === 1) {
        // A horned dragon in profile, with a swept brow and a short snout.
        plate("M178 234Q169 242 155 237L151 231L157 225L173 223Z", 151, 224, 23, 13);
        p("M154 230L148 218L162 224Z", grad(218, 229, "#fffcd7", "#fcb545", "#a34420"), edge, 1.3);
        p("M163 224Q168 221 166 213Q175 219 172 228Z", grad(213, 226, "#fff9b4", "#f39f2d", "#8a361b"), edge, 1.3);
        plate("M180 231L172 235L161 233L156 236L148 233L150 228L155 227Q161 216 173 222Z", 149, 220, 22, 14, 1.1);
        p("M156 228L169 224L163 231L159 231Z", edge);
        p("M158 228L165 226L162 229Z", "#fff38e");
        p("M154 227L165 220L175 224L166 223Z", "#ffd670");
        p("M150 232L164 234L155 235Z", edge);
        p("M154 233L156 237L157 233M160 234L161 236L163 234", "#fff3cf");
        oval(152, 230, 1.1, 0.68, edge);
        jewel(172, 229, 2.8);
      } else if (n === 2) {
        ice(161, 231, -1.14, 9, 17);
        ice(162, 230, -0.58, 10, 19);
        ice(167, 229, -0.13, 8, 16);
        plate("M153 234L159 225L170 221L181 230L171 240L162 237Z", 155, 221, 20, 18, 1.35);
        p("M155 234L166 228L170 223L171 238Z", "#0f2d70ac");
        p("M170 223L180 230L172 229Z", "#d3ffffb8");
        p("M157 234L166 234L171 238L177 231", null, "#93eeff", 1);
        crest(168, 230, 0.84);
      } else {
        leaf(164, 234, -1.24, 10, 19);
        leaf(166, 231, -0.83, 13, 22);
        leaf(170, 231, -0.34, 11, 20);
        plate("M151 235Q162 234 165 221Q175 220 181 231Q170 244 151 235Z", 152, 220, 24, 19, 1.4);
        p("M156 235Q167 235 169 225Q171 236 156 235Z", "#ffe285");
        leaf(167, 237, 0.52, 9, 14);
        jewel(173, 232, 2.5);
      }
      c.restore();
    }
    function cuirass() {
      const n = selection.outfit;
      if (!n) return;
      const [hi, mid, low, trim] = metals[n];
      pauldron(true);
      p("M166 228L177 222Q184 227 192 222L202 228L198 255H166Z", low, edge, 1.6);
      p("M166 241L184 246L201 240L199 248L184 253L166 248Z", enamel(241, 11), edge);
      plate("M165 228L174 224L185 231L195 224L204 229L201 241L184 248L166 241Z", 164, 224, 35, 23, 1.35);
      p("M171 225L184 234L198 225L193 235L184 239L173 233Z", trim, edge, 0.8);
      p("M169 237L184 244L200 237", null, trim, 1.2);
      jewel(184, 237, 4.4);
    }
    function waistArmor() {
      const n = selection.outfit;
      const [hi, mid, low, trim] = metals[n];
      p("M167 251H198L203 270L191 276L183 271L176 276L161 269Z", "#242032", edge, 1.5);
      for (const mirror of [false, true]) {
        c.save();
        if (mirror) c.transform(-1, 0, 0, 1, 365, 0);
        if (n === 1) {
          for (let i = 2; i >= 0; i--) {
            c.save();
            c.translate(-2.1 * i, 4.25 * i);
            plate("M165 254L180 257L180 266L174 263L164 264L161 260Z", 162, 254, 17, 10, 0.84);
            p("M164 259L170 261L178 260L165 258Z", "#ffb65a99");
            c.restore();
          }
        } else if (n === 2) {
          plate("M164 254L180 257L175 277L165 272L157 271Z", 158, 255, 21, 19, 1.15);
          p("M159 270L169 261L175 275L165 270Z", "#122a63ba");
          plate("M164 255L180 256L176 268L161 263Z", 162, 254, 17, 12, 0.85);
          ice(170, 261, 3.41, 5.7, 11);
        } else {
          plate("M165 255L180 257Q181 273 164 277Q158 270 165 255Z", 161, 256, 16, 21, 1.3);
          leaf(171, 257, -2.16, 11, 18);
          leaf(175, 257, -2.73, 12, 18);
        }
        oval(167, 259, 1, 1, trim, edge, 0.45);
        c.restore();
      }
      const tab = [
        "",
        "M178 257H188L190 273L183 280L176 273Z",
        "M177 257H189L188 267L183 275L178 267Z",
        "M178 257H188Q197 269 183 279Q170 269 178 257Z",
      ][n];
      plate(tab, 177, 257, 10, 20);
      if (n === 1) crest(183, 266, 0.69);
      if (n === 2) ice(183, 261, Math.PI, 6.5, 11);
      if (n === 3) leaf(183, 261, Math.PI, 10, 14);
      p("M165 250Q181 253 199 250L200 257Q181 261 164 257Z", grad(250, 259, "#734533", "#311e25"), edge, 1.25);
      for (const x of [168, 174, 192, 197]) oval(x, 255, 1, 1, trim, edge, 0.45);
      p("M171 252L183 254L195 252L190 257L183 260L176 257Z", border(252, 8), edge, 0.85);
      jewel(183, 255, 4.7);
    }
    function bracer() {
      const [hi, mid, low, trim] = metals[selection.outfit];
      plate("M162 240Q170 241 177 237L182 249Q173 254 163 253Q155 250 162 240Z", 159, 238, 15, 15);
      p("M164 242L167 251M176 239L180 249", null, trim, 1.6);
      p("M167 244L173 242", null, "#fff6dc", 1.35);
      jewel(172, 247, 2.4);
    }
    function armoredLegs(phase, amount) {
      const [hi, mid, low, trim] = metals[selection.outfit];
      for (const side of [-1, 1]) {
        c.save();
        stride(side, phase, amount);
        const near = side === 1;
        p(
          near ? "M166 262L182 269L169 294L156 293Z" : "M186 269L199 261L209 279L206 294H195L194 283Z",
          "#30283d",
          edge,
          1.5,
        );
        p(
          near
            ? "M159 286L172 289L169 297L170 304H149Q147 296 156 294Z"
            : "M194 288L207 286L208 293Q218 294 217 303H194Z",
          low,
          edge,
          1.65,
        );
        c.save();
        if (side < 0) c.transform(-1, 0, 0, 1, 366, -1);
        const n = selection.outfit;
        const toe = [
          "",
          "M149 301Q149 295 156 294L163 293L168 301Z",
          "M149 301L151 296L159 293L166 297L167 301Z",
          "M149 301Q149 293 161 293Q167 294 168 301Z",
        ][n];
        plate(toe, 149, 293, 12, 8, 0.78);
        if (n === 1) {
          p("M150 301L151 297L154 301ZM155 301L156 296L159 301ZM160 301L161 296L164 301Z", border(296, 6), edge, 0.6);
        } else if (n === 2) {
          p("M150 300L158 295L165 300L157 298Z", "#c1faff");
          p("M155 300L158 297L162 300Z", "#143778");
        } else {
          p("M150 300Q155 299 161 294Q159 300 150 300Z", "#aaf891");
          p("M153 300Q160 300 163 296", null, trim, 0.8);
        }
        p("M152 297L155 296", null, "#fff", 0.85);
        c.restore();
        p(near ? "M150 301H168" : "M196 300H216", null, trim, 1.1);
        p(near ? "M161 277L175 282L169 296L155 292Z" : "M193 281L209 277L207 292L195 295Z", enamel(278, 18), edge, 1.4);
        p(near ? "M158 290L168 293" : "M196 292L206 290", null, trim, 1.4);
        const [x, y] = near ? [166, 279] : [202, 278];
        c.save();
        c.translate(x, y);
        if (x > 180) c.scale(-1, 1);
        plate(
          [
            "",
            "M-10 -8L-4 -5L0 -7L9 -2L7 5L-1 9L-8 4Z",
            "M-9 -3L0 -7L9 -2L7 5L-1 9L-8 3Z",
            "M-9 -6Q3 -8 9 -2Q8 5 -1 9Q-10 6 -9 -6Z",
          ][selection.outfit],
          -8,
          -7,
          13,
          15,
        );
        c.restore();
        crest(x, y, 0.78);
        p(near ? "M162 286L166 291L170 288" : "M197 287L201 291L205 286", null, hi, 1.15);
        p(near ? "M153 302L165 302" : "M199 301L213 301", null, low, 0.75);
        c.restore();
      }
    }
    function farBracer() {
      const [hi, mid, low, trim] = metals[selection.outfit];
      p("M198 242L211 241L215 252Q207 256 200 252Z", enamel(243, 11), edge, 1.4);
      p("M209 243L212 252", null, trim, 1.25);
    }
    const hairColors =
      gear.hair === "hair_sakura"
        ? ["Sakura", "#ffcbde", "#f978a3", "#97265e", "#fff4f4"]
        : gear.hair === "hair_aurora"
          ? ["Aurora", "#b3fff8", "#1fb9bb", "#362273", "#eaffcf"]
          : tones[selection.tone];
    function hairLayer(front) {
      const { style } = selection;
      const [, top, mid, dark, shine] = hairColors;
      const hair = grad(145, 213, top, mid, dark);
      if (!front) {
        if (style === 2) {
          p(
            "M164 156Q146 136 131 159L139 158Q125 177 131 199L136 193Q132 213 148 225Q145 215 154 209Q171 196 164 156Z",
            hair,
            ink,
            1.6,
          );
          p("M137 183Q138 161 154 157M139 190L137 197", null, shine, 1.8);
          oval(156, 166, 7, 12, "#bf2037", ink);
          oval(154, 165, 2, 7, gold);
        }
        if (style === 1)
          p(
            "M156 164L139 158L145 176L132 184L146 191L140 204L155 201L158 216L172 207L212 206L226 193L232 175L222 177L227 158L210 163Z",
            hair,
            ink,
            1.6,
          );
        else if (style === 3)
          p("M145 182Q139 144 186 144Q232 145 224 188L227 216Q210 224 190 216Q159 229 141 215Z", hair, ink, 1.6);
        else
          p(
            "M155 161Q182 129 218 160L226 184L221 181L223 200L217 196L210 211L169 224L170 219L159 222L160 214L149 211L152 206L145 195L148 193L142 186L151 179L153 173Z",
            hair,
            ink,
            1.6,
          );
        return;
      }
      const crown = selection.hat
        ? "M153 169L214 162L220 174"
        : [
            "M148 177Q145 157 171 148L165 139L188 145Q213 136 223 170",
            "M147 175L143 147L164 155L165 132L184 149L200 130L204 150L222 141L220 172",
            "M146 180C145 134 220 126 222 173",
            "M145 179C144 127 227 134 224 177",
          ][style];
      const ends = [
        "L222 190L216 186L217 197Q207 193 204 182Q203 192 191 199L192 186Q183 196 173 196L177 190L168 204L164 197L160 198L153 187Z",
        "L228 187L215 182L219 195L204 182L198 194L193 180L174 191L178 181L162 202L159 189L150 196Z",
        "Q225 192 214 199Q217 187 205 177Q197 191 171 192L180 184Q163 190 166 208Q151 198 154 183Z",
        "L221 208L214 197L212 188L205 188L202 178L200 188L178 190L175 182L174 190L168 191L164 211Q151 205 150 185Z",
      ];
      p(crown + ends[style], hair, ink, 1.45);
      const highlights = [
        "M157 180l3 9M180 178l-3 6M199 176l-2 7M211 176l4 7",
        "M156 177l1 9M170 177l-4 7M189 173l-6 6M207 174l6 5",
        "M157 184Q163 176 173 175M180 182Q192 180 199 173M213 176l4 6",
        "M156 181l1 8M161 181l1 5M182 177v5M188 177v4M214 175l1 4",
      ];
      if (gear.hair === "hair_sakura") {
        for (const a of [0, 1.26, 2.51, 3.77, 5.03]) {
          c.save();
          c.translate(158, 184);
          c.rotate(a);
          oval(0, -5, 3.6, 5, "#fff2f6", "#b92965", 0.8);
          c.restore();
        }
        oval(158, 184, 3, 3, gold);
      }
      p(highlights[style], null, shine, 1.45);
      if (!selection.hat)
        p(
          style === 1 ? "M152 159l3 8M170 146l4 10M197 143l-3 8" : "M158 165Q167 153 186 152M192 152l4 1",
          null,
          shine,
          2.1,
        );
    }
    function drawEye(x, y, w, open, look) {
      if (open < 0.09) {
        p("M" + (x - w) + " " + y + "q" + w + " 4 " + 2 * w + " -1", null, "#321a17", 1.75);
        return;
      }
      c.save();
      c.translate(0, y + 1);
      c.scale(1, open);
      c.translate(0, -y - 1);
      oval(x, y, w, 8.2, "#fff9eb");
      c.translate(0.75 * look, -1.25 * look);
      oval(x + 1, y, w * 0.73, 7.7, grad(y - 5, y + 8, "#331c19", "#ba6229"), ink, 0.8);
      oval(x + 1, y - 1, 2.9, 5, "#291519");
      oval(x - 0.6, y - 3, 1.9, 2, "white");
      oval(x + 3, y + 4, 0.95, 1, "#ffdc80");
      c.translate(-0.75 * look, 1.25 * look);
      p("M" + (x - w - 2) + " " + (y - 6) + "q3 2 4 0q7 -4 " + (w * 2 - 2) + " 1", null, "#321a17", 2.4);
      c.restore();
    }
    function head(open, look) {
      hairLayer(false);
      p(
        "M163 181L211 177Q217 187 215 205Q215 221 187 225Q172 225 164 214Q153 214 155 202Q157 197 162 201Z",
        grad(185, 225, "#df8d63", "#ffdeb8", "#ffebd0"),
        ink,
        1.4,
      );
      p("M160 208Q157 202 162 204L165 210M192 213l2 -1", null, shade, 1.2);
      for (const [x, y, w] of [
        [181, 201, 7.6],
        [207, 199, 5.7],
      ]) {
        drawEye(x, y, w, open, look);
      }
      oval(174, 212, 5, 2, "#ff977970");
      oval(210, 209, 3, 1.6, "#ff977970");
      p("M188 218q4 1 8 -2", null, "#a85542", 1.1);
      hairLayer(true);
    }
    function hat() {
      c.save();
      c.translate(0, 5);
      p("M152 171Q174 154 217 158L219 169Q190 165 152 179Z", "#250e15aa");
      const leather = grad(118, 172, "#724330", "#392422", "#160e15");
      p(
        "M135 153Q154 149 163 133Q169 123 182 119L187 119L193 128L199 133L206 119Q213 119 216 130Q221 145 236 143Q233 164 214 167L165 172Q143 170 135 153Z",
        leather,
        "#1c0f11",
        2,
      );
      p(
        "M138 155Q154 153 168 135L164 147L159 154Q181 148 180 123L186 121Q190 140 198 139L207 122L211 125Q213 148 232 148L228 156Q214 143 203 150Q176 150 155 163Z",
        "#543329",
      );
      p("M140 153Q154 150 166 132L179 123M186 122Q197 147 206 123M211 124Q218 145 233 146", null, "#bf8250", 1.3);
      p("M143 158Q161 156 170 143M215 144L226 152", null, "#976340", 0.9);
      p("M145 164C158 171 193 143 225 160L219 166Q187 160 151 173Z", "#24131a", "#180e11", 1.5);
      p(
        "M148 166Q181 149 215 154L221 163Q184 160 152 175Z",
        grad(154, 175, "#fc5641", "#ac101e", "#5b0719"),
        "#220e17",
        1.45,
      );
      p("M150 168Q181 153 214 156", null, "#ff8a55", 1.05);
      p("M155 171Q181 158 218 161Q185 161 155 173Z", "#6e0717");
      p("M151 175Q183 158 221 163Q211 168 193 167Q169 169 151 175Z", "#2c1019", "#180e11", 1);
      p("M160 171Q188 161 213 163", null, "#d54832", 0.7);
      p("M192 137L199 139L206 136L205 147L200 152L193 148Z", "#8d491c", "#261313", 1.5);
      p("M194 139L200 141L204 139L203 146L200 149L196 146Z", grad(139, 149, "#ffc44e", "#ffe78b", "#b35d1c"));
      oval(198, 143, 1.5, 1.5, "#fffbd5");
      c.restore();
    }
    const period = 5000;
    function pivot(x, y, angle) {
      c.translate(x, y);
      c.rotate(angle);
      c.translate(-x, -y);
    }
    // The cape is behind the legs. The hem follows the chest with a delay.
    function mantle(phase, breath) {
      const n = selection.outfit;
      const [hi, mid, low, trim] = metals[n];
      c.save();
      c.translate(167, 228 - 1.4 * breath);
      c.transform(1, 0, 0.052 * Math.sin(phase - 0.8), 1, 0, 0);
      const shape = [
        "",
        "M7 0Q-3 37 -36 51L-23 52L-29 61L-9 55L-5 60L11 45L18 10Z",
        "M7 0Q1 33 -31 54L-21 53L-18 64L-8 56L-1 60L13 32L15 5Z",
        "M7 0Q-4 34 -34 46Q-25 55 -16 49Q-20 56 -25 61Q-3 62 14 34L11 5Z",
      ][n];
      p(shape, grad(1, 61, low, "#21142d", low, mid), edge, 1.5);
      p("M4 10Q-2 41 -23 49Q-10 45 -3 36Q-6 48 -14 53Q-2 49 7 30Z", mid + "a0");
      if (n === 1) p("M-14 46L-7 34L-9 41L-2 37L-13 51L-10 44Z", trim);
      if (n === 2) crest(-12, 46, 0.8);
      if (n === 3) leaf(-9, 39, -2.2, 7, 13);
      p(
        n === 3
          ? "M-29 46Q-16 48 -8 37M-19 58Q-6 54 -1 47"
          : n === 1
            ? "M-26 50L-17 49L-21 56L-8 51"
            : "M-23 51L-18 50L-16 59L-8 52",
        null,
        trim,
        1.1,
      );
      c.restore();
    }
    function crest(x, y, scale = 1) {
      const [hi, mid, low, trim, gem] = metals[selection.outfit];
      c.save();
      c.translate(x, y);
      c.scale(scale, scale);
      if (eclipse) {
        for (let i = 0; i < 8; i++) {
          p("M-2 -4L0 -9L2 -4Z", trim, edge, 0.65);
          c.rotate(Math.PI / 4);
        }
        oval(0, 0, 5, 5, gem, trim, 1.3);
        oval(1, -1, 4.3, 4.3, low);
        oval(-2, 3, 1, 1, "#fffaab");
      } else if (royal) {
        p("M-7 -5L-3 -2L0 -7L3 -2L7 -5L5 4H-5Z", border(-6, 10), edge);
        jewel(0, 0, 2.7);
      } else if (selection.outfit === 1) {
        p(
          "M-8 -6L-3 -3L0 -5L3 -3L8 -6L6 0L3 1L2 5L0 6L-2 5L-3 1L-6 0Z",
          grad(-6, 6, "#fff9b0", "#ffb633", "#98350f"),
          edge,
          1,
        );
        p("M-5 -2L-1 0L-1 2L-4 1ZM5 -2L1 0L1 2L4 1Z", low);
        p("M0 -3L1 0L0 4L-1 0Z", "#fff8b4");
      } else if (selection.outfit === 2) {
        for (let i = 0; i < 6; i++) {
          p("M0 0V-7M-2 -5L0 -3L2 -5", null, "#e7ffff", 0.95);
          c.rotate(Math.PI / 3);
        }
        jewel(0, 0, 3.4);
      } else {
        p("M0 6Q-9 0 1 -7Q8 1 0 6Z", grad(-7, 6, "#fcff9e", gem, mid), trim, 1);
        p("M0 6Q-1 1 1 -4M0 2L3 -1", null, low, 0.8);
      }
      c.restore();
    }
    function twinkle(x, y, r, tint) {
      if (r < 0.15) return;
      softLight(x, y, r * 1.8, r * 1.8, tint + "98");
      c.save();
      c.translate(x, y);
      c.scale(r, r);
      p("M0 -1Q.06 -.08 .8 0Q.06 .08 0 1Q-.06 .08 -.8 0Q-.06 -.08 0 -1", "#fffde6");
      c.restore();
    }
    function aura(phase) {
      const n = selection.outfit;
      const [hi, mid, low, trim, gem] = metals[n];
      const tint = eclipse ? "#ff874c" : royal ? "#ed8aff" : [null, "#ff8638", "#75e6ff", "#79ffac"][n];
      c.save();
      c.globalCompositeOperation = "lighter";
      softLight(182, 302, 56, 8, tint + "4a");
      softLight(163, 255, 44, 46, tint + "36");
      for (let ring = 0; ring < 2; ring++) {
        c.save();
        c.translate(186, 305);
        c.scale(1, 0.16);
        c.rotate(phase * (ring ? 1 : -1));
        const radius = ring ? 49 : 58;
        for (let k = 0; k < 3; k++) {
          c.beginPath();
          c.arc(0, 0, radius, 0, 1.45);
          c.lineWidth = 1.1;
          c.strokeStyle = tint + "be";
          c.stroke();
          c.rotate((2 * Math.PI) / 3);
        }
        c.restore();
      }
      for (let i = 0; i < 20; i++) {
        const t = ((phase / (2 * Math.PI)) * (1 + (i % 2)) + i * 0.618034) % 1;
        const life = Math.sin(t * Math.PI);
        const x = 184 + (i % 2 ? 1 : -1) * (25 + ((i * 17) % 39)) + 5 * Math.sin(phase * 2 + i);
        const y = 302 - t * (63 + ((i * 23) % 60));
        const size = (1.2 + (i % 5) * 0.72) * life;
        softLight(x, y, size * 2.6, size * 2.6, tint + "52");
        if (i % 3 === 0) {
          twinkle(x, y, size, tint);
          continue;
        }
        c.save();
        c.translate(x, y);
        c.scale(size, size);
        c.rotate(n === 1 ? 0.4 * Math.sin(i + phase) : phase + i);
        c.globalAlpha *= life * 0.72;
        if (n === 1) p("M0 -1.6Q-.1 -.3 .5 .1Q.8 1 -.2 .9Q-1 .5 0 -1.6", grad(-1, 1, "#ff3c12", "#ffb338", "#fff494"));
        if (n === 2) p("M0 -1.45L.63 0L0 1.2L-.63 0Z", grad(-1, 1, "#fbffff", "#72d9ff", "#2951ae"), "#cbfbff", 0.12);
        if (n === 3) p("M0 1Q-1.4 -.15 .3 -1.3Q1.2 .3 0 1", grad(-1, 1, "#fffb93", "#5de785", "#10705a"));
        c.restore();
      }
      c.restore();
    }
    function shimmer(phase) {
      const [hi, mid, low, trim, gem] = metals[selection.outfit];
      c.save();
      c.globalCompositeOperation = "lighter";
      for (const [x, y, offset] of [
        [183, 255, 0],
        [166, 279, 2],
        [203, 278, 4],
        [165, 291, 5],
        [207, 298, 1],
      ]) {
        const pulse = Math.pow(Math.max(0, Math.cos(phase + offset)), 9);
        softLight(x, y, 6, 6, gem + "2c");
        twinkle(x - 2.6, y - 2.2, 3.8 * pulse, hi);
      }
      c.restore();
    }
    function chestMotion(breath, sway) {
      c.translate(184, 265);
      c.transform(1 + 0.009 * breath, 0, -0.024 * sway, 1 + 0.046 * breath, 0, 0);
      c.translate(-184, -265);
    }
    // The spa camera orbits the character. Project the joints into the same
    // coordinate system as the inventory art, with +z pointing at the viewer.
    function spaPose(angle, phase, open, look, step, walk, rest, wave, leap, ms) {
      const front = Math.cos(angle);
      const side = Math.abs(Math.sin(angle));
      const back = front < 0;
      const armor = selection.outfit;
      const swing = Math.sin(step) * walk;
      const lift = Math.cos(step) * walk;
      const breath = Math.sin(phase * 2);
      const dip = 21 * rest - 3 * Math.abs(swing) + 6 * leap;
      const lean = side * (walk * 4 + leap * 3);
      const pivotX = 184 + lean + 1.8 * swing * front;
      const carrying = gear.weapon && wave < 0.06;
      const [hi, mid, low, trim] = metals[armor] || [];
      // Perspective changes the height of each contact point, not the whole figure.
      function leg(sign) {
        const stride = sign * swing;
        const bend = Math.max(0, sign * lift);
        const advance = 24 * stride + 25 * rest + 8 * leap * sign;
        const spread = sign * (19 - walk * 7 - 5 * rest);
        const depth = front * advance - spread * side;
        const footX = 184 + front * spread + side * advance;
        const footY = 302 + depth * 0.16 - 12 * bend - (8 - 5 * sign) * leap;
        const hipX = 184 + 9 * sign * front;
        const hipY = 264 + dip;
        const kneeX = (hipX + footX) / 2 + side * (4 + 10 * bend + 8 * rest + 5 * leap);
        const kneeY = (hipY + footY) / 2 - 3 * bend - 10 * rest;
        const toe = side * 6 + sign * front * 2.5;
        const line = new Path2D();
        line.moveTo(hipX, hipY);
        line.lineTo(kneeX, kneeY);
        line.lineTo(footX, footY - 5);
        paint(line, null, armor ? edge : ink, 15);
        paint(line, null, armor ? "#35273f" : grad(hipY, footY, shade, skin, shade), 12);
        c.save();
        c.translate(footX, footY);
        c.rotate(-0.16 * stride * side + bend * 0.19);
        if (armor) {
          oval(toe * 0.6, -5, 10, 6, low, edge, 1.55);
          oval(toe, -6, 8.4, 4.7, grad(-11, -2, hi, mid, low), edge, 1);
          p("M-8 -2H9", null, trim, 1.35);
          p("M-4 -7L1 -9L4 -6", null, hi, 1.3);
        } else {
          oval(toe * 0.6, -4, 8 + side * 1.8, 5.1, grad(-9, 1, skin, "#ffce9e", shade), ink, 1.25);
          if (front > -0.36) {
            c.translate(toe + 2, -3);
            p("M0 2V0M2.6 2V.3", null, rim, 0.78);
          }
          p("M-4 -6Q-2 -8 1 -7", null, light, 1.2);
        }
        c.restore();
        if (armor) {
          c.save();
          c.translate(kneeX, kneeY);
          c.rotate(-Math.atan2(footX - kneeX, footY - kneeY));
          p("M-8 0H8L6 13L0 16L-7 13Z", enamel(0, 16), edge, 1.4);
          p("M-6 11L0 14L6 11", null, trim, 1.4);
          plate("M-9 -5L0 -9L9 -5L7 4L0 9L-8 4Z", -8, -8, 16, 16);
          if (back) p("M-7 -2L0 2L7 -2", null, trim, 1.35);
          else crest(0, 0, 0.74);
          c.restore();
        } else {
          oval(kneeX, kneeY, 5.7, 5.2, skin);
          p("M" + (kneeX - 3) + " " + kneeY + "q2 -3 4 -2", null, light, 1.45);
        }
      }

      function arm(sign) {
        const near = sign < 0;
        const shoulder = pivotX + 17 * front * sign;
        const outward = (near ? 1 : -1) * (back ? -1 : 1);
        const swingAngle = side * sign * swing * 0.65;
        c.save();
        c.translate(shoulder, 232);
        if (near && wave > 0.06) {
          c.rotate(outward * (1.79 + 0.39 * Math.sin(ms * 0.014)) * wave);
        } else {
          c.rotate(swingAngle - sign * (0.38 * leap + 0.16 * rest) - side * 0.63 * rest);
        }
        c.scale(outward, 1 - 0.12 * Math.abs(swing * front));
        c.translate(-167, -232);
        restingArm(phase, near);
        c.restore();
      }
      function held() {
        c.save();
        c.translate(pivotX - 9 + 13 * side, 235 - breath + swing * 1.2);
        c.rotate(-0.045 * lift);
        c.scale(0.46 + 0.54 * side, 1);
        c.translate(-170, -235);
        if (back) {
          p("M168 234Q187 218 204 236L224 238L218 249Q198 256 178 245Z", grad(228, 250, shade, skin, shade), ink, 1.45);
          if (armor) farBracer();
          drawProp();
          supportingHand();
        } else {
          prop(phase);
          accessories();
        }
        c.restore();
      }
      function feathers() {
        if (!gear.wings) return;
        for (const sign of [1, -1]) {
          c.save();
          c.translate(pivotX - side * 17, 239 + lift * 1.6);
          c.scale(sign < 0 ? 0.62 + 0.38 * Math.abs(front) : Math.max(0.07, Math.abs(front) - 0.24 * side), 1);
          c.translate(-183, -240);
          wings(phase + 0.04 * swing, sign);
          c.restore();
        }
      }
      function cloak() {
        if (!armor) return;
        if (!back) return mantle(phase + 0.12 * swing, breath);
        c.save();
        c.translate(pivotX - 8 * side, 226);
        c.transform(
          0.58 + 0.42 * Math.abs(front),
          0,
          -0.4 * side + 0.065 * Math.sin(phase * 2 + 1) + 0.065 * swing,
          1 - 0.16 * rest,
          0,
          0,
        );
        const hem = 55 + breath * 2 + lift * 2;
        const path =
          "M-16 0Q-17 25 -24 " +
          hem +
          "L-11 " +
          (hem - 4) +
          "L0 " +
          (hem + 4) +
          "L10 " +
          (hem - 4) +
          "L24 " +
          hem +
          "Q16 22 16 0Z";
        p(path, grad(0, hem, low, mid, low), edge, 1.6);
        p("M-12 6L-18 46L-10 43L0 51L10 43L18 46L12 6", null, trim, 1.5);
        p("M-10 6L-12 39L-4 16L0 41L5 15L13 39L10 6Z", low + "81");
        crest(0, 25, 1.42);
        c.restore();
      }

      if (armor && selection.effects) aura(phase);
      c.save();
      c.translate(0, dip);
      if (!back) {
        feathers();
        cloak();
      }
      if (!carrying) arm(1);
      if (back && carrying) held();
      c.restore();
      const first = front * swing * 24 - side * 14 > 0 ? -1 : 1;
      leg(first);
      leg(-first);
      c.save();
      c.translate(0, dip);
      c.save();
      c.translate(pivotX, 266);
      c.scale(1 - 0.21 * side * side, 1);
      c.translate(-184, -266);
      chestMotion(breath, Math.sin(phase));
      body();
      if (armor) {
        cuirass();
        waistArmor();
      } else if (back) {
        p("M167 230Q183 217 200 230L196 252Q181 256 168 252Z", grad(228, 252, shade, skin, "#ffc591"));
        p("M174 232Q184 236 192 232M184 236V245", null, "#d9896266", 1);
      }
      c.restore();
      if (!back && carrying) held();
      if (!carrying) arm(-1);
      else if (back) {
        // The near elbow comes forward around the torso, behind the cape.
        c.save();
        c.translate(pivotX + 4 * side, 233);
        c.scale(-1, 1);
        c.translate(-184, -233);
        restingElbow();
        restingHand();
        c.restore();
      }
      if (back) cloak();
      if (back) feathers();
      c.translate(pivotX - 184, -1.8 * breath - 0.8 * Math.abs(swing));
      pivot(185, 222, -0.078 * rest - 0.035 * swing + 0.022 * Math.sin(phase * 2 - 0.45));
      spaHead(front, side, open, look);
      c.restore();
    }

    function spaHead(front, side, open, look) {
      const [, top, mid, dark, shine] = hairColors;
      const hair = grad(143, 218, top, mid, dark);
      const profile = Math.min(1, Math.max(0, (side - 0.43) / 0.57));
      const rear = Math.max(0, -front);
      const earX = 153 + side * 26 + rear * 29;
      hairLayer(false);
      if (front > -0.56) {
        const cheek = side * 6;
        c.save();
        c.translate(cheek, 0);
        p(
          "M158 180Q186 166 214 181L216 197Q219 201 217 205Q216 221 191 225Q163 224 158 202Z",
          grad(185, 225, "#df8d63", "#ffdeb8", "#ffebd0"),
          ink,
          1.45,
        );
        c.restore();
        const x = 172 + side * 22 + profile * 10 + rear * 17;
        const farX = 198 + side * 21;
        if (front > -0.34) {
          const width = Math.max(0.34, 1 - 0.2 * profile - rear * 1.5);
          c.save();
          c.translate(x, 201);
          c.scale(width, 1);
          c.translate(-181, -201);
          drawEye(181, 201, 7.6, open, look);
          oval(175, 212, 4.6, 2, "#ff977970");
          c.restore();
          if (front > 0.47) {
            c.save();
            const farWidth = Math.min(1, (front - 0.47) * 2.65);
            c.translate(farX, 200);
            c.scale(farWidth, 1);
            c.translate(-207, -199);
            drawEye(207, 199, 7 - 0.95 * profile, open, look);
            oval(210, 209, 3, 1.6, "#ff977970");
            c.restore();
          }
          if (front > -0.09) {
            c.save();
            c.translate(184 + 29 * side, 216);
            c.scale(1 - 0.47 * profile, 1);
            p("M-4 1Q0 3 4 -1", null, "#a85542", 1.12);
            p("M0 -4l2 -1", null, shade, 0.92);
            c.restore();
          }
        }
        if (gear.glasses && front > -0.28) {
          c.save();
          c.translate(x - 181, 0);
          glasses(front < 0.71);
          c.restore();
        }
      }
      // The near temple moves across the cheek and meets the nape on the far side.
      if (front > -0.62) {
        c.save();
        c.translate(6 * side, -3 * (1 - side));
        hairLayer(true);
        c.restore();
      }
      if (front < 0.74 && front >= -0.56) {
        const border = 157 + Math.min(1, (0.74 - front) / 1.32) * 66;
        const end = Math.min(222, border + 4);
        const topY = selection.hat ? 163 : 148;
        const outline =
          "M148 182Q146 " +
          topY +
          " 181 " +
          topY +
          "Q" +
          end +
          " " +
          topY +
          " " +
          end +
          " 184L" +
          (end + 2) +
          " 206L" +
          (end - 5) +
          " 202L" +
          (end - 3) +
          " 216L" +
          (end - 13) +
          " 211L" +
          (end - 18) +
          " 221L" +
          (end - 24) +
          " 215L" +
          (end - 31) +
          " 222L" +
          (end - 44) +
          " 214L149 206Z";
        if (front < -0.34) {
          p(outline, hair, ink, 1.3);
          p("M158 173Q165 155 190 156M195 156l6 2", null, shine, 1.9);
          p("M158 189L165 207L166 198L179 215L184 207L191 214L201 198L202 209L210 192", null, dark + "85", 1.5);
        } else {
          const temple = 151 + side * 30 + rear * 43;
          p(
            "M148 181Q" +
              temple +
              " 165 " +
              (temple + 4) +
              " 177L" +
              (temple + 6) +
              " 205L" +
              (temple - 2) +
              " 199L" +
              (temple - 6) +
              " 215L156 211Z",
            hair,
          );
          p("M" + (temple + 4) + " 178l2 27-8 -6-4 13", null, ink, 1.25);
        }
      }
      if (front < 0.99 && front >= -0.56) {
        const r = 4.9 * (1 - rear * 0.72);
        oval(earX, 205, r, 6.7, skin, ink, 1.25);
        oval(earX, 206, r * 0.5, 3, "#e18765");
      }
      if (front < -0.56) {
        // Keep the characteristic silhouette and the selected haircut at the back.
        const style = selection.style;
        const edgePath = [
          "M146 181Q144 153 174 151L165 139L188 146Q219 137 224 175L221 195L223 208L213 205L213 215L203 211L198 219L189 214L183 222L175 216L166 220L164 212L154 215L155 204L147 206Z",
          "M145 190L140 151L166 156L161 135L185 149L201 128L204 149L224 139L219 173L227 191L220 207L203 212L196 222L184 217L174 223L163 212L151 216Z",
          "M147 174Q146 141 183 143Q225 141 223 182L220 207L210 202L204 216L193 212L183 220L166 212L158 218L147 202Z",
          "M145 182Q139 144 186 144Q232 145 224 188L227 216Q210 224 190 216Q159 229 141 215Z",
        ][style];
        p(edgePath, hair, ink, 1.5);
        p("M154 169Q163 154 186 154M191 154l7 1", null, shine, 2);
        for (let i = 0; i < 5; i++) {
          const a = 150 + i * 13;
          p("M" + a + " " + (183 + (i % 2) * 6) + "q2 13 9 22l1 -7", null, dark + "95", 1.24);
          p("M" + (a + 5) + " " + (181 + (i % 2) * 6) + "l2 8", null, shine + "88", 1);
        }
        if (gear.hair === "hair_sakura") {
          for (let k = 0; k < 5; k++)
            oval(208 + Math.sin(k * 1.257) * 5, 187 + Math.cos(k * 1.257) * 5, 3.1, 3.1, "#fff7ef", rim, 0.7);
          oval(208, 187, 3, 3, gold);
        }
      }
      if (front < -0.56 && side > 0.2) {
        const x = 223 - side * 19;
        if (side > 0.56) p("M" + x + " 202Q222 209 220 194Q226 214 " + x + " 218Z", skin, ink, 1.1);
        p("M" + (x - 4) + " 180q-2 12 4 19l3 -6 4 15", null, dark, 1.1);
        oval(x, 206, side * 6, side * 8, skin, ink, 1.2);
        oval(x + 1, 206, side * 3, side * 4, shade);
        p("M" + (x + 6) + " 188q-2 16 6 21", null, shine + "80", 1.25);
      }
      if (selection.hat) {
        if (front >= 0 || gear.hat === "hat_crown") headwear();
        else if (gear.hat === "hat_pirate") {
          p(
            "M133 155Q155 150 163 129L185 139L207 124Q220 149 235 147Q229 174 191 175Q143 178 133 155Z",
            grad(124, 175, "#825136", "#25131b", "#402121"),
            ink,
            2,
          );
          p(
            "M144 159Q186 176 227 153L223 165Q185 183 150 168Z",
            grad(154, 177, "#ff8048", "#a40c27", "#6b1426"),
            edge,
            1.4,
          );
          p("M172 165L185 169L195 166L198 179L184 173L170 178Z", "#c91e2b", ink, 1.3);
        } else if (gear.hat === "hat_aviator") {
          p(
            "M142 172Q137 128 182 123Q226 125 226 170L216 184Q183 169 147 184Z",
            grad(124, 183, "#b97838", "#663520", "#3a2023"),
            edge,
            1.8,
          );
          p("M143 155Q183 171 226 155L226 165Q182 181 144 164Z", "#312233", edge);
          p("M177 161H193V172H177Z", null, gold, 2);
        } else {
          p(
            "M144 155Q183 174 224 155L222 163Q185 181 145 163Z",
            gear.hat === "hat_lotus" ? "#ff92b5" : "#847acf",
            edge,
            1.35,
          );
          oval(183, 168, 4, 4, gold, ink, 1);
        }
      }
    }

    function draw(
      ms,
      {
        view,
        stage = false,
        battle = false,
        portrait = false,
        empty = false,
        step = 0,
        walk = 0,
        brace = 0,
        kick = 0,
        aim = 0,
        rest = 0,
        wave = 0,
        leap = 0,
      } = {},
    ) {
      c.save();
      c.lineJoin = c.lineCap = "round";
      const t = (ms % period) / period;
      const phase = t * Math.PI * 2;
      const breath = Math.sin(2 * phase);
      const sway = Math.sin(phase);
      const look = (1 - Math.cos(phase)) ** 5 / 32;
      const blink = Math.min(...[0.21, 0.68, 0.738].map((at) => Math.abs(t - at)));
      const open = (1 - rest) * (1 - Math.exp(-((blink / 0.014) ** 4)));
      if (view !== undefined) {
        if (Math.sin(view) < 0) c.transform(-1, 0, 0, 1, 368, 0);
        spaPose(view, phase, open, look, step, walk, rest, wave, leap, ms);
        c.restore();
        return;
      }
      if (stage) scene(phase);
      if (!portrait) {
        if (!battle) {
          softLight(161, 304, 16, 3, "#190703ed");
          softLight(205, 303, 16, 3, "#190703ed");
        }
        const hipShift = 21 * rest + 8 * leap;
        if (gear.wings) {
          c.save();
          c.translate(0, hipShift);
          wings(phase);
          c.restore();
        }
        c.save();
        c.translate(0, 304);
        c.scale(1, 1 - hipShift / 37);
        c.translate(0, -304);
        if (selection.outfit) {
          if (selection.effects) aura(phase);
          mantle(phase, breath);
          armoredLegs(step, walk);
        } else legs(step, walk);
        c.restore();
        c.translate(0, hipShift + 4 * brace + 2 * kick - 3 * walk * Math.abs(Math.sin(step)));
        pivot(184, 266, 0.065 * walk + 0.055 * brace - 0.11 * kick);
        c.save();
        // The hips stay planted while the chest lifts.
        chestMotion(breath, sway);
        if (empty) restingElbow();
        body();
        cuirass();
        c.restore();
        if (selection.outfit) {
          waistArmor();
          if (selection.effects) shimmer(phase);
        }
        // A mão apoiada na cintura acompanha o cotovelo, sem a rotação do outro braço.
        if (empty) {
          c.save();
          chestMotion(breath, sway);
          restingHand();
          c.restore();
        }
        c.save();
        c.translate(0.72 * sway, -1.3 * breath);
        pivot(170, 234, -0.13 * kick - 0.08 * walk * Math.sin(step) + 0.032 * Math.sin(2 * phase - 0.6) - 0.045 * look);
        if (empty) {
          pivot(167, 232, wave * (1.68 + 0.36 * Math.sin(ms * 0.014)) + 0.37 * leap);
          restingArm(phase);
        } else if (battle) {
          // Limita só a pose para o objeto não sumir atrás do rosto.
          const rotation = Math.max(-0.88, Math.min(0.14, 0.16 - aim));
          c.translate(-10 * rotation - 5 * kick, -2 * rotation + 2 * kick);
          prop(phase, rotation);
        } else prop(phase);
        if (!empty) accessories();
        c.restore();
      }
      c.save();
      c.translate(0.95 * sway, -1.85 * breath - 0.5 * look);
      pivot(
        185,
        222,
        -0.085 * rest -
          0.035 * walk * Math.sin(step) -
          0.045 * brace +
          0.026 * Math.sin(2 * phase - 0.45) -
          0.067 * look,
      );
      head(open, look);
      pivot(185, 168, 0.012 * Math.sin(2 * phase - 1.2));
      if (gear.glasses) glasses();
      if (selection.hat) headwear();
      const flash = Math.max(0, 1 - Math.abs(t - 0.42) * 13);
      if (selection.effects && selection.hat && flash > 0) {
        c.translate(196, 146);
        c.scale(flash, flash);
        c.rotate(phase - 0.6);
        softLight(0, 0, 10, 10, "#ffdf89ac");
        p("M0 -7Q.3 -.4 5 0Q.3 .4 0 7Q-.3 .4 -5 0Q-.3 -.4 0 -7", "#fffbe1");
      }
      c.restore();
      c.restore();
    }

    function thumbnail(id, i) {
      c.resetTransform();
      c.clearRect(0, 0, 240, 190);

      if (id === "cuts") {
        c.setTransform(1.85, 0, 0, 1.85, 120 - 183 * 1.85, 95 - 177 * 1.85);
        hairLayer(false);
        c.globalCompositeOperation = "destination-out";
        oval(187, 199, 28, 25, "black");
        c.globalCompositeOperation = "source-over";
        hairLayer(true);
      } else {
        const scale = i ? 2.42 : 3;
        c.setTransform(scale, 0, 0, scale, 120 - 183 * scale, 95 - 245 * scale);
        if (i) {
          cuirass();
          waistArmor();
          pauldron();
        } else
          p(
            "M161 238Q183 244 205 238L209 255Q198 255 192 267L177 267Q171 256 157 255Z",
            grad(239, 267, "#8292aa", "#fff", "#e4edfc"),
            ink,
            1.6,
          );
      }
    }
    return { draw, thumbnail, icon, drawProp };
  }
  return { create, tones };
})();
