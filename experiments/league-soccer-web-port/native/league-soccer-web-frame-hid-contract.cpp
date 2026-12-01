#include <cassert>
#include <cmath>
#include <cstdint>
#include <vector>

#include "league-soccer-web-frame-hid.hpp"
#include "league-soccer-web-frame-tick.hpp"
#include "league-soccer-web-controller-slot.hpp"

struct SelectedPlayerState { int32_t player_id; };

static int32_t selected_player_id(void* user_data) {
  auto* state = static_cast<SelectedPlayerState*>(user_data);
  return state ? state->player_id : -1;
}

static int32_t verify_web_tick(const LSTickContext*, void* user_data) {
  auto* hid = static_cast<LSWebFrameHIDevice*>(user_data);
  return (hid && hid->GetButton(e_ButtonFunction_Shot)) ? 73 : -73;
}

int main() {
  LSWebControllerSlot browserController;
  std::vector<IHIDevice*> controllerDevices;
  assert(browserController.AppendTo(controllerDevices));
  assert(browserController.ControllerIndex() == 0);
  assert(controllerDevices.size() == 1u);
  assert(controllerDevices[0] == &browserController.Device());
  assert(!browserController.AppendTo(controllerDevices));
  assert(controllerDevices.size() == 1u);

  LSWebFrameHIDevice& hid = browserController.Device();
  assert(hid.IsScriptedInput());
  assert(hid.SetFrame((1u << e_ButtonFunction_ShortPass) |
                      (1u << e_ButtonFunction_Sprint), 0.25f, -0.75f));
  assert(hid.GetButton(e_ButtonFunction_ShortPass));
  assert(hid.GetButton(e_ButtonFunction_Sprint));
  assert(!hid.GetPreviousButtonState(e_ButtonFunction_ShortPass));
  const Vector3 direction = hid.GetDirection();
  const float diagonalLength = std::sqrt(0.25f * 0.25f + 0.75f * 0.75f);
  assert(std::fabs(direction.coords[0] - (0.25f / diagonalLength)) < 0.0001f);
  assert(std::fabs(direction.coords[1] - (-0.75f / diagonalLength)) < 0.0001f);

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
  const Vector3 inputDirection = hid.GetDirection();
  const float inputLength = std::sqrt(0.5f * 0.5f + 0.4f * 0.4f);
  assert(std::fabs(inputDirection.coords[0] - (-0.5f / inputLength)) < 0.0001f);
  assert(std::fabs(inputDirection.coords[1] - (0.4f / inputLength)) < 0.0001f);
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
  assert(hid.ApplyPlayerFrame(context, 1, 7));
  assert(!hid.GetButton(e_ButtonFunction_LongPass));
  context.input_count = LS_TICK_CONTEXT_MAX_INPUTS + 1u;
  assert(!hid.ApplyPlayerFrame(context, 0, 7));

  context.input_count = 1u;
  context.inputs[0] = {0, 7, 1u << e_ButtonFunction_Shot, 1u, 0.0f, 0.6f};
  SelectedPlayerState selected{7};
  LSWebFrameTickBinding binding{&hid, 0, selected_player_id, &selected,
                                verify_web_tick, &hid};
  assert(ls_web_frame_tick(&context, &binding) == 73);
  assert(hid.GetButton(e_ButtonFunction_Shot));

  // Native player switching changes the HumanGamer selection. The web bridge
  // must query the new ID and route that player's input on the next tick.
  context.inputs[0] = {0, 8, 1u << e_ButtonFunction_LongPass, 1u, 0.0f, 0.6f};
  selected.player_id = 8;
  assert(ls_web_frame_tick(&context, &binding) == -73);
  assert(hid.GetButton(e_ButtonFunction_LongPass));
  assert(!hid.GetButton(e_ButtonFunction_Shot));

  selected.player_id = -1;
  assert(ls_web_frame_tick(&context, &binding) == -73);
  assert(!hid.GetButton(e_ButtonFunction_LongPass));
  assert(ls_web_frame_tick(&context, nullptr) == -1);
  return 0;
}
