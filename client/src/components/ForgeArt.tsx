import { MATERIALS, type Material } from "@ddtank/shared";

export function MaterialIcon({ id }: { id: Material }) {
  const i = MATERIALS.indexOf(id);
  const color = ["#66e793", "#55ddff", "#ab7aff", "#ffad31", "#ff474d", "#7bea64", "#51baff", "#e67bff"][i];
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="h-full w-full"
      style={{ filter: "drop-shadow(0 0 4px " + color + "88)" }}
      strokeLinejoin="round"
    >
      {i < 5 ? (
        <g transform="rotate(17 32 32)">
          <path d="M14 23 27 5 40 7 51 24 46 49 31 59 16 48Z" fill={color} stroke="#1b0b15" strokeWidth="4" />
          <path d="M14 23 27 5 40 7 51 24 36 17Z" fill="white" opacity=".7" />
          <path d="M14 23 36 17 23 28 16 48Z" fill="white" opacity=".39" />
          <path d="M51 24 46 49 31 59 41 38 36 17Z" fill="#1f134d" opacity=".53" />
          <path d="M16 48 31 59 41 38 27 46 23 28Z" fill="#321449" opacity=".29" />
          <path d="M16 24 36 17 40 37 31 55M23 28 27 46" fill="none" stroke="#fff" opacity=".6" />
          <path d="M20 13 23 21 32 23 23 25 20 34 18 25 9 23 18 21Z" fill="white" />
        </g>
      ) : (
        <g>
          <path
            d="M24 17Q20 3 32 4Q44 3 40 17M19 39 12 59 25 54 33 60 40 50 53 56 45 37"
            stroke="#ffd05d"
            strokeWidth="4"
            fill="#a62924"
          />
          <path d="M32 9 55 20 52 42 32 55 12 42 9 20Z" fill="#aa580c" stroke="#ffda75" strokeWidth="3" />
          <path d="M32 14 50 23 47 39 32 49 17 39 14 23Z" fill={color} stroke="#512117" strokeWidth="2" />
          <path d="M16 23 32 16 47 23 27 30Z" fill="#fff" opacity=".48" />
          {i === 5 ? (
            <path
              d="M32 33C9 24 33 14 32 33C40 10 51 35 32 33C55 40 31 53 32 33C24 55 11 30 32 33"
              fill="#fffec0"
              stroke="#306416"
              strokeWidth="1.4"
            />
          ) : (
            <path
              d={i === 6 ? "M32 21 42 25Q42 37 32 43Q22 37 22 25ZM32 24V39" : "M21 28H41L34 21M43 36H23L30 43"}
              fill="none"
              stroke="#fff"
              strokeWidth="3.5"
            />
          )}
        </g>
      )}
      {i < 5 && (
        <text
          x="43"
          y="57"
          fill="#fff5b2"
          stroke="#330d09"
          strokeWidth="4"
          paintOrder="stroke"
          fontSize="19"
          textAnchor="middle"
          fontWeight="900"
        >
          {["I", "II", "III", "IV", "V"][i]}
        </text>
      )}
    </svg>
  );
}

export function Workshop() {
  return (
    <svg className="workshop" aria-hidden="true" viewBox="0 0 500 260" preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="masonry" width="84" height="46" patternUnits="userSpaceOnUse">
          <path fill="#251420" d="M0 0H84V46H0Z" />
          <path fill="#4a2b2a" stroke="#170f1b" strokeWidth="3" d="M0 0H84V23H0ZM-42 23H42V46H-42ZM42 23H126V46H42Z" />
          <path stroke="#81503b" d="M4 3H80M0 26H38M46 26H84" />
        </pattern>
        <radialGradient id="hearth" cy="80%" r="74%">
          <stop stopColor="#ffef6a" />
          <stop offset=".3" stopColor="#ff8904" />
          <stop offset=".65" stopColor="#c43109" />
          <stop offset="1" stopColor="#240f19" />
        </radialGradient>
        <linearGradient id="iron" x2="0" y2="1">
          <stop stopColor="#ffe19b" />
          <stop offset=".16" stopColor="#976559" />
          <stop offset=".35" stopColor="#493346" />
          <stop offset=".8" stopColor="#191629" />
          <stop offset="1" stopColor="#96553c" />
        </linearGradient>
      </defs>
      <rect width="500" height="260" fill="url(#masonry)" />
      <path d="M0 0H500V260H0Z" fill="#10081588" />
      <path d="M112 220V145A138 138 0 0 1 388 145V220" fill="url(#hearth)" stroke="#1e0e17" strokeWidth="30" />
      <path
        d="M112 220V145A138 138 0 0 1 388 145V220"
        fill="none"
        stroke="url(#iron)"
        strokeDasharray="35 3"
        strokeWidth="24"
      />
      <path d="M128 206V145A122 122 0 0 1 372 145V206" fill="none" stroke="#fc873d" strokeWidth="3" />
      <g className="forgefire" fill="#ffbb13">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={i}
            transform={`translate(${140 + i * 36},194) scale(1,${i % 2 ? 0.8 : 1.1})`}
            d="M0 0Q-21 -42 2 -72Q-3 -50 13 -47Q39 -73 26 -107Q58 -73 42 -31L49 -43Q58 -19 41 0Z"
          />
        ))}
      </g>
      <path d="M0 195H500V260H0Z" fill="#321a1b" stroke="#b25622" strokeWidth="6" />
      <path d="M0 215H500M0 239H500" stroke="#1a0d16" strokeWidth="5" />
      <path
        d="M133 154H352L345 181Q278 177 290 212L330 223V237H174V223L206 211Q219 185 182 184Q145 180 133 154Z"
        fill="url(#iron)"
        stroke="#1e1019"
        strokeWidth="5"
      />
      <path d="M137 155H351" stroke="#ffdb81" strokeWidth="5" />
      <g className="smith-hammer" stroke="#28111b" strokeWidth="4" transform="rotate(-28 378 138)">
        <path d="M297 99H415V115H297Z" fill="#b0591e" />
        <path d="M305 101H404" stroke="#ffc066" />
        <path d="M278 72H317V142H278L272 132V82Z" fill="url(#iron)" />
        <path d="M279 77V137M312 77V137" stroke="#ffb947" />
        <path d="M286 109 295 99 305 109 295 119Z" fill="#ff6619" stroke="#ffd269" />
      </g>
      {Array.from({ length: 22 }, (_, i) => (
        <circle
          key={i}
          className="forge-ember"
          cx={138 + i * 11}
          cy={185 - (i % 6) * 16}
          r={1 + (i % 3) * 0.5}
          fill="#ffe78c"
          style={{ animationDelay: -i * 0.29 + "s" }}
        />
      ))}
    </svg>
  );
}
