#include "league-soccer-animation-selection-snapshot.hpp"

#include <chrono>
#include <cstdint>
#include <cstdio>

namespace {

using Clock = std::chrono::steady_clock;
using namespace league_soccer_animation_snapshot;

constexpr uint32_t kPlayersPerTick = 22u;
constexpr uint32_t kTicks = 2000u;

PlayerCommandQueue make_queue() {
  PlayerCommandQueue queue;
  for (uint32_t i = 0; i < 8u; ++i) {
    PlayerCommand command{};
    command.desiredVelocityFloat = static_cast<float>(i) * 0.25f;
    queue.push_back(command);
  }
  return queue;
}

template <typename Work>
uint64_t measure_ns(Work work) {
  const auto start = Clock::now();
  work();
  return static_cast<uint64_t>(
      std::chrono::duration_cast<std::chrono::nanoseconds>(Clock::now() - start).count());
}

}  // namespace

int main() {
  const PlayerCommandQueue queue = make_queue();
  uint64_t baseline_sink = 0u;

  const uint64_t baseline_ns = measure_ns([&] {
    for (uint64_t tick = 1u; tick <= kTicks; ++tick) {
      for (uint32_t player = 0; player < kPlayersPerTick; ++player) {
        CaptureContext context{};
        begin_context(context, tick, 0, static_cast<int32_t>(player), 0, queue, 0u);
        baseline_sink += context.snapshot.command_count;
      }
    }
  });

  const uint64_t observed_ns = measure_ns([&] {
    for (uint64_t tick = 1u; tick <= kTicks; ++tick) {
      for (uint32_t player = 0; player < kPlayersPerTick; ++player) {
        CaptureContext context{};
        begin_context(context, tick, 0, static_cast<int32_t>(player), 0, queue, 0u);
        capture_pre_query_rejection(&context, LS_ANIM_REJECTION_STAGE_REQUEUE_GUARD);
      }
    }
  });

  const uint64_t expected_records = kPlayersPerTick;
  const uint32_t stored_records = count();
  const uint32_t dropped_records = dropped();
  if (stored_records != expected_records || dropped_records != 0u || baseline_sink == 0u)
    return 1;

  const double attempts = static_cast<double>(kTicks) * kPlayersPerTick;
  const double baseline_per_attempt = static_cast<double>(baseline_ns) / attempts;
  const double observed_per_attempt = static_cast<double>(observed_ns) / attempts;
  const double added_per_attempt = observed_per_attempt - baseline_per_attempt;

  std::printf("observer benchmark: %u ticks x %u players, %u queued commands\n",
              kTicks, kPlayersPerTick, static_cast<unsigned>(queue.size()));
  std::printf("baseline begin_context: %.1f ns/attempt\n", baseline_per_attempt);
  std::printf("begin_context + publish: %.1f ns/attempt\n", observed_per_attempt);
  std::printf("incremental publish cost: %.1f ns/attempt\n", added_per_attempt);
  std::printf("last-tick records: %u, dropped: %u\n", stored_records, dropped_records);
  return 0;
}
