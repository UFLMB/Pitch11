#include "league-soccer-animation-selection-snapshot.hpp"

#include <algorithm>
#include <array>
#include <atomic>
#include <cassert>
#include <cstdint>
#include <thread>
#include <vector>

int main() {
  using namespace league_soccer_animation_snapshot;

  CaptureContext first{};
  first.snapshot.simulation_tick = 10;
  first.snapshot.player_id = 7;
  publish(first);
  assert(count() == 1);
  assert(dropped() == 0);

  std::array<LSAnimationSelectionSnapshot, kMaxRecordsPerTick> copied{};
  assert(league_soccer_copy_animation_selection_snapshots(copied.data(), copied.size()) == 1);
  assert(copied[0].simulation_tick == 10);
  assert(copied[0].player_id == 7);
  assert(copied[0].capture_sequence == 1);

  /* Publishing the same context twice must not duplicate a record. */
  publish(first);
  assert(count() == 1);

  /* A new simulation tick resets the bounded per-tick buffer. */
  CaptureContext next_tick{};
  next_tick.snapshot.simulation_tick = 11;
  publish(next_tick);
  assert(count() == 1);
  assert(dropped() == 0);

  /* Multiple simulation writers may publish concurrently. */
  constexpr uint32_t thread_count = 4;
  constexpr uint32_t records_per_thread = 50;
  std::atomic<bool> done{false};
  std::atomic<bool> reader_ok{true};

  std::thread reader([&]() {
    std::array<LSAnimationSelectionSnapshot, kMaxRecordsPerTick> local{};
    while (!done.load()) {
      const uint32_t copied_count =
          league_soccer_copy_animation_selection_snapshots(local.data(), local.size());
      if (copied_count > kMaxRecordsPerTick) reader_ok.store(false);
      for (uint32_t i = 0; i < copied_count; ++i)
        if (local[i].simulation_tick != 11) reader_ok.store(false);
      (void)league_soccer_get_animation_selection_snapshot_count();
      (void)league_soccer_get_animation_selection_snapshot_dropped_count();
    }
  });

  std::vector<std::thread> writers;
  for (uint32_t thread_id = 0; thread_id < thread_count; ++thread_id) {
    writers.emplace_back([thread_id]() {
      for (uint32_t i = 0; i < records_per_thread; ++i) {
        CaptureContext context{};
        context.snapshot.simulation_tick = 11;
        context.snapshot.player_id = static_cast<int32_t>(thread_id * 100 + i);
        publish(context);
      }
    });
  }
  for (auto& writer : writers) writer.join();
  done.store(true);
  reader.join();

  assert(reader_ok.load());
  assert(count() == 1 + thread_count * records_per_thread);
  assert(dropped() == 0);

  const uint32_t total = league_soccer_copy_animation_selection_snapshots(
      copied.data(), static_cast<uint32_t>(copied.size()));
  assert(total == count());
  std::vector<uint64_t> sequences;
  sequences.reserve(total);
  for (uint32_t i = 0; i < total; ++i) sequences.push_back(copied[i].capture_sequence);
  std::sort(sequences.begin(), sequences.end());
  for (uint32_t i = 1; i < total; ++i) assert(sequences[i] > sequences[i - 1]);

  /* The 256-record cap is enforced and overflow is counted, not written. */
  while (count() < kMaxRecordsPerTick) {
    CaptureContext context{};
    context.snapshot.simulation_tick = 11;
    publish(context);
  }
  CaptureContext overflow{};
  overflow.snapshot.simulation_tick = 11;
  publish(overflow);
  assert(count() == kMaxRecordsPerTick);
  assert(dropped() == 1);

  /* Copy API rejects null/zero-capacity destinations and resets on the next tick. */
  assert(league_soccer_copy_animation_selection_snapshots(nullptr, 1) == 0);
  assert(league_soccer_copy_animation_selection_snapshots(copied.data(), 0) == 0);
  CaptureContext final_tick{};
  final_tick.snapshot.simulation_tick = 12;
  publish(final_tick);
  assert(count() == 1);
  assert(dropped() == 0);
  assert(league_soccer_copy_animation_selection_snapshots(copied.data(), copied.size()) == 1);
  assert(copied[0].simulation_tick == 12);

  return 0;
}
