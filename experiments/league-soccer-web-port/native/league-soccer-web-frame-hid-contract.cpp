#include <cassert>
#include <cmath>
#include <cstdint>

#include "league-soccer-web-frame-hid.hpp"

int main() {
  LSWebFrameHIDevice hid;
  assert(hid.IsScriptedInput());
  assert(hid.SetFrame((1u << e_ButtonFunction_ShortPass) |
                      (1u << e_ButtonFunction_Sprint), 0.25f, -0.75f));
  assert(hid.GetButton(e_ButtonFunction_ShortPass));
  assert(hid.GetButton(e_ButtonFunction_Sprint));
  assert(!hid.GetPreviousButtonState(e_ButtonFunction_ShortPass));
  const Vector3 direction = hid.GetDirection();
  assert(std::fabs(direction.coords[0] - 0.25f) < 0.0001f);
  assert(std::fabs(direction.coords[1] + 0.75f) < 0.0001f);

  assert(hid.SetFrame(1u << e_ButtonFunction_ShortPass, 0.0f, 0.0f));
  assert(hid.GetPreviousButtonState(e_ButtonFunction_ShortPass));
  assert(hid.GetPreviousButtonState(e_ButtonFunction_Sprint));
  assert(!hid.GetButton(e_ButtonFunction_Sprint));

  assert(!hid.SetFrame(1u << e_ButtonFunction_Size, 0.0f, 0.0f));
  assert(!hid.SetFrame(0, 1.01f, 0.0f));
  assert(!hid.SetFrame(0, NAN, 0.0f));

  LSTickPlayerInput input{1, 4, 1u << e_ButtonFunction_Shot, 1u, -0.5f, 0.4f};
  assert(hid.SetPlayerInput(input));
  assert(hid.GetButton(e_ButtonFunction_Shot));
  assert(std::fabs(hid.GetDirection().coords[0] + 0.5f) < 0.0001f);
  input.valid = 0;
  assert(!hid.SetPlayerInput(input));

  LSTickContext context{};
  context.schema_version = LS_TICK_CONTEXT_SCHEMA_VERSION;
  context.valid = 1u;
  context.delta_ms = LS_TICK_CONTEXT_FIXED_DELTA_MS;
  context.input_count = 1u;
  context.inputs[0] = {0, 7, 1u << e_ButtonFunction_LongPass, 1u, 0.1f, 0.8f};
  assert(hid.ApplyPlayerFrame(context, 0, 7));
  assert(hid.GetButton(e_ButtonFunction_LongPass));
  assert(!hid.GetButton(e_ButtonFunction_Shot));
  assert(!hid.ApplyPlayerFrame(context, 1, 7));
  assert(!hid.GetButton(e_ButtonFunction_LongPass));
  context.input_count = LS_TICK_CONTEXT_MAX_INPUTS + 1u;
  assert(!hid.ApplyPlayerFrame(context, 0, 7));
  return 0;
}
