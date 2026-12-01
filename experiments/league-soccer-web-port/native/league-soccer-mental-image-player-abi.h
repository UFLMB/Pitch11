#ifndef PITCH11_LEAGUE_SOCCER_MENTAL_IMAGE_PLAYER_ABI_H
#define PITCH11_LEAGUE_SOCCER_MENTAL_IMAGE_PLAYER_ABI_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LS_MENTAL_IMAGE_PLAYER_SCHEMA_VERSION 1u
#define LS_MENTAL_IMAGE_MAX_PLAYERS 22u
#define LS_MENTAL_IMAGE_BALL_SAMPLES 300u
#define LS_MENTAL_IMAGE_ROLE_COUNT 10u

#pragma pack(push, 1)
typedef struct LSMentalImageVec3 {
  float x;
  float y;
  float z;
} LSMentalImageVec3;

typedef struct LSMentalImageFormationEntry {
  int32_t role;
  LSMentalImageVec3 database_position;
  LSMentalImageVec3 position;
} LSMentalImageFormationEntry;

// Pointer-free counterpart of upstream PlayerImage at the pinned revision.
// The upstream Player* back-reference is intentionally excluded.
typedef struct LSMentalImagePlayerImage {
  int32_t team_id;
  int32_t side;
  int32_t player_id;
  LSMentalImageVec3 position;
  LSMentalImageVec3 direction_vec;
  LSMentalImageVec3 body_direction_vec;
  float velocity;
  LSMentalImageVec3 movement;
  LSMentalImageFormationEntry formation_entry;
  LSMentalImageFormationEntry dynamic_formation_entry;
} LSMentalImagePlayerImage;

typedef struct LSMentalImageSnapshot {
  uint32_t schema_version;
  uint32_t valid;
  uint32_t tick;
  uint32_t actual_time_ms;
  uint32_t player_count;
  LSMentalImagePlayerImage players[LS_MENTAL_IMAGE_MAX_PLAYERS];
  LSMentalImageVec3 ball_predictions[LS_MENTAL_IMAGE_BALL_SAMPLES];
} LSMentalImageSnapshot;
#pragma pack(pop)

#ifdef __cplusplus
}

static_assert(sizeof(LSMentalImageVec3) == 12, "Vector3 ABI must be 12 bytes");
static_assert(sizeof(LSMentalImageFormationEntry) == 28, "FormationEntry ABI must be 28 bytes");
static_assert(sizeof(LSMentalImagePlayerImage) == 124, "PlayerImage ABI must be 124 bytes");
static_assert(offsetof(LSMentalImageSnapshot, players) == 20, "MentalImage metadata ABI changed");
static_assert(offsetof(LSMentalImageSnapshot, ball_predictions) == 20 + 22 * 124,
              "MentalImage ball prediction offset changed");
static_assert(sizeof(LSMentalImageSnapshot) == 20 + 22 * 124 + 300 * 12,
              "MentalImage snapshot ABI size changed");
#endif

#endif
