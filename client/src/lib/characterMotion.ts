import { MOVE_STEP_PX, type MatchPlayerState } from "@ddtank/shared";

/** Visual interpolation only. Physics always uses the confirmed position. */
export class CharacterMotion {
  private last = 0;
  private x = 0;
  private y = 0;
  private target = 0;
  private step = 0;
  private walk = 0;
  private brace = 0;
  private until = 0;

  sample(player: MatchPlayerState, now: number, aiming: boolean, charging: boolean) {
    const dt = Math.max(0, now - this.last);
    const delta = Math.abs(player.x - this.target);
    if (!this.last || dt > 250 || !aiming || delta > MOVE_STEP_PX * 4 || player.frozenTurns > 0) {
      this.x = player.x;
      this.y = player.y;
      this.walk = 0;
      this.until = 0;
    } else {
      if (delta) this.until = now + 95;
      const blend = 1 - Math.exp(-dt / 32);
      this.x += (player.x - this.x) * blend;
      this.y += (player.y - this.y) * blend;
      this.walk += ((now < this.until ? 1 : 0) - this.walk) * (1 - Math.exp(-dt / 55));
      this.step += (dt * this.walk * Math.PI) / 205;
    }
    this.brace += ((charging ? 1 : 0) - this.brace) * (1 - Math.exp(-dt / 95));
    this.target = player.x;
    this.last = now;
    return { x: this.x, y: this.y, step: this.step, walk: this.walk, brace: this.brace };
  }
}
