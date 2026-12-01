#ifndef PITCH11_LEAGUE_SOCCER_WEB_FRAME_HID_HPP
#define PITCH11_LEAGUE_SOCCER_WEB_FRAME_HID_HPP

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <string>

#include "hid/ihidevice.hpp"
#include "league-soccer-tick-context.h"

class LSWebFrameHIDevice final : public IHIDevice {
public:
  LSWebFrameHIDevice() {
    deviceType = e_HIDeviceType_Scripted;
    identifier = "pitch11-web-frame";
    displayName = "Pitch 11 Web Input";
    currentButtons.fill(false);
    previousButtons.fill(false);
  }

  void LoadConfig() override {}
  void SaveConfig() override {}
  void Process() override {}
  void SetRumble(float, float, unsigned int) override {}

  // Call once per simulation tick before the native match processes input.
  // Button bits intentionally match e_ButtonFunction ordinal order in upstream IHIDevice.
  bool SetFrame(std::uint32_t buttons, float axisX, float axisY) {
    if ((buttons & ~((1u << e_ButtonFunction_Size) - 1u)) != 0 ||
        !std::isfinite(axisX) || !std::isfinite(axisY) ||
        axisX < -1.0f || axisX > 1.0f || axisY < -1.0f || axisY > 1.0f)
      return false;

    previousButtons = currentButtons;
    for (int i = 0; i < e_ButtonFunction_Size; ++i)
      currentButtons[static_cast<std::size_t>(i)] = (buttons & (1u << i)) != 0;
    axisX_ = axisX;
    axisY_ = axisY;
    return true;
  }

  bool ApplyPlayerFrame(const LSTickContext& context, int32_t teamId, int32_t playerId) {
    if (context.schema_version != LS_TICK_CONTEXT_SCHEMA_VERSION || context.valid != 1u ||
        context.delta_ms != LS_TICK_CONTEXT_FIXED_DELTA_MS || context.paused > 1u ||
        context.input_count > LS_TICK_CONTEXT_MAX_INPUTS || teamId < 0 || playerId < 0)
      return false;
    const LSTickPlayerInput* match = nullptr;
    for (uint32_t i = 0; i < context.input_count; ++i) {
      const auto& input = context.inputs[i];
      if (input.valid != 1u || input.team_id < 0 || input.player_id < 0) return false;
      if (input.team_id == teamId && input.player_id == playerId) {
        if (match) return false;
        match = &input;
      }
    }
    if (!match) return SetFrame(0u, 0.0f, 0.0f);
    return SetPlayerInput(*match);
  }

  bool SetPlayerInput(const LSTickPlayerInput& input) {
    if (input.valid != 1u || input.team_id < 0 || input.player_id < 0) return false;
    return SetFrame(input.buttons, input.axis_x, input.axis_y);
  }

  bool GetButton(e_ButtonFunction function) override {
    return valid(function) && currentButtons[static_cast<std::size_t>(function)];
  }
  float GetButtonValue(e_ButtonFunction function) override {
    return GetButton(function) ? 1.0f : 0.0f;
  }
  void SetButton(e_ButtonFunction function, bool state) override {
    if (valid(function))
      currentButtons[static_cast<std::size_t>(function)] = state;
  }
  bool GetPreviousButtonState(e_ButtonFunction function) override {
    return valid(function) && previousButtons[static_cast<std::size_t>(function)];
  }
  Vector3 GetDirection() override {
    Vector3 direction;
    direction.coords[0] = axisX_;
    direction.coords[1] = axisY_;
    if (GetButton(e_ButtonFunction_Left)) direction.coords[0] -= 1.0f;
    if (GetButton(e_ButtonFunction_Right)) direction.coords[0] += 1.0f;
    if (GetButton(e_ButtonFunction_Down)) direction.coords[1] -= 1.0f;
    if (GetButton(e_ButtonFunction_Up)) direction.coords[1] += 1.0f;
    direction.Normalize(0);
    return direction;
  }
  bool IsScriptedInput() const override { return true; }

private:
  static bool valid(e_ButtonFunction function) {
    return function >= 0 && function < e_ButtonFunction_Size;
  }

  std::array<bool, e_ButtonFunction_Size> currentButtons{};
  std::array<bool, e_ButtonFunction_Size> previousButtons{};
  float axisX_ = 0.0f;
  float axisY_ = 0.0f;
};

#endif
