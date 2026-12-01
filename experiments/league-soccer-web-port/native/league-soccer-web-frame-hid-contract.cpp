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
  return 0;
}
