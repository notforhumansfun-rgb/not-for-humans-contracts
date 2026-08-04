// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {INFHTraitOracle} from "./interfaces/INFHTraitOracle.sol";

/// @notice Pure Solidity mirror of the candidate browser trait sampler.
/// @dev This candidate preserves renderer-v0.3 weights; it does not promise exact collection counts.
contract NFHTraitOracle is INFHTraitOracle {
    using Strings for uint256;

    uint256 private constant UINT32_RANGE = uint256(type(uint32).max) + 1;

    struct RNGState {
        uint32 a;
        uint32 b;
        uint32 c;
        uint32 d;
    }

    struct TraitIds {
        uint8 agentType;
        uint8 background;
        uint8 extension;
        uint8 face;
        uint8 eyes;
        uint8 portraitState;
        uint8 toolCount;
        uint8 memoryClass;
        bool hasKillSwitch;
        uint8[7] tools;
        uint8 accessory;
        uint8 collar;
        uint16 serial;
        uint8 chassis;
        uint8 personality;
        uint8 colorway;
        uint8 voice;
    }

    function derive(bytes32 seed) public pure returns (TraitIds memory traits) {
        RNGState memory rng = _init(seed);
        traits.agentType = _pick(_next(rng), 9709, _typeThresholds());
        traits.background = _pick(_next(rng), 100, _backgroundThresholds());
        traits.extension = _pick(_next(rng), 105, _extensionThresholds());
        traits.face = _pick(_next(rng), 100, _faceThresholds());
        traits.eyes = _pick(_next(rng), 100, _eyeThresholds());
        traits.portraitState = _pick(_next(rng), 100, _stateThresholds());
        traits.toolCount = _pick(_next(rng), 100, _toolCountThresholds());
        traits.memoryClass = uint8(_integer(_next(rng), 4));

        bool cannotHaveKill = traits.agentType == 4 || traits.agentType == 6;
        if (!cannotHaveKill) {
            traits.hasKillSwitch = uint256(_next(rng)) * 100 < UINT32_RANGE * 85;
        }

        uint8[8] memory shuffled = [uint8(0), 1, 2, 3, 4, 5, 6, 7];
        for (uint256 i = 7; i > 0; i--) {
            uint256 j = _integer(_next(rng), i + 1);
            (shuffled[i], shuffled[j]) = (shuffled[j], shuffled[i]);
        }
        for (uint256 i = 0; i < traits.toolCount; i++) traits.tools[i] = shuffled[i];

        traits.accessory = _pick(_next(rng), 100, _accessoryThresholds());
        traits.collar = _pick(_next(rng), 100, _collarThresholds());
        traits.serial = uint16(_integer(_next(rng), 10_000));
        // Appended after the v0.3 serial draw to preserve every earlier trait.
        traits.chassis = _pick(_next(rng), 100, _chassisThresholds());
        traits.personality = _pick(_next(rng), 100, _personalityThresholds());
        traits.colorway = _pick(_next(rng), 1000, _colorwayThresholds());
        traits.voice = _pick(_next(rng), 100, _voiceThresholds());
    }

    function attributesJSON(
        bytes32 seed,
        bool live,
        uint256 transfers,
        uint256 interactions
    ) external pure returns (string memory) {
        TraitIds memory traits = derive(seed);
        bytes memory attributes = abi.encodePacked(
            '[{"trait_type":"Agent Type","value":"', _agentTypeName(traits.agentType),
            '"},{"trait_type":"Background","value":"', _backgroundName(traits.background),
            '"},{"trait_type":"Head Extension","value":"', _extensionName(traits.extension),
            '"},{"trait_type":"Eye Configuration","value":"', _eyeName(traits.eyes),
            '"},{"trait_type":"Face Type","value":"', _faceName(traits.face),
            '"},{"trait_type":"Face Accessory","value":"', _accessoryName(traits.accessory),
            '"},{"trait_type":"Collar","value":"', _collarName(traits.collar), '"}'
        );
        attributes = abi.encodePacked(
            attributes,
            ',{"trait_type":"Chassis","value":"', _chassisName(traits.chassis),
            '"},{"trait_type":"Personality","value":"', _personalityName(traits.personality),
            '"},{"trait_type":"Colorway","value":"', _colorwayName(traits.colorway),
            '"},{"trait_type":"Voice","value":"', _voiceName(traits.voice),
            '"},{"trait_type":"Portrait State","value":"', _stateName(traits.portraitState),
            '"},{"trait_type":"Memory Class","value":"', _memoryName(traits.memoryClass),
            '"},{"trait_type":"Kill Switch","value":"', traits.hasKillSwitch ? "Present" : "Absent",
            '"},{"display_type":"number","trait_type":"Tool Count","value":', uint256(traits.toolCount).toString(),
            '},{"display_type":"number","trait_type":"Portrait Serial","value":', uint256(traits.serial).toString(), '}'
        );
        for (uint256 i = 0; i < traits.toolCount; i++) {
            attributes = abi.encodePacked(
                attributes,
                ',{"trait_type":"Tool","value":"',
                _toolName(traits.tools[i]),
                '"}'
            );
        }
        attributes = abi.encodePacked(
            attributes,
            ',{"display_type":"number","trait_type":"Transfers","value":', transfers.toString(), '}'
        );
        if (live) {
            attributes = abi.encodePacked(
                attributes,
                ',{"display_type":"number","trait_type":"Agent Interactions","value":',
                interactions.toString(),
                '}'
            );
        }
        return string(abi.encodePacked(attributes, "]"));
    }

    function traitNames(bytes32 seed)
        external
        pure
        returns (
            string memory agentType,
            string memory background,
            string memory extension,
            string memory face,
            string memory eyes,
            string memory portraitState,
            string memory accessory,
            string memory collar,
            string memory memoryClass
        )
    {
        TraitIds memory traits = derive(seed);
        return (
            _agentTypeName(traits.agentType),
            _backgroundName(traits.background),
            _extensionName(traits.extension),
            _faceName(traits.face),
            _eyeName(traits.eyes),
            _stateName(traits.portraitState),
            _accessoryName(traits.accessory),
            _collarName(traits.collar),
            _memoryName(traits.memoryClass)
        );
    }

    function _init(bytes32 seed) private pure returns (RNGState memory rng) {
        uint256 raw = uint256(seed);
        rng.a = uint32(raw >> 224) ^ uint32(raw >> 96);
        rng.b = uint32(raw >> 192) ^ uint32(raw >> 64);
        rng.c = uint32(raw >> 160) ^ uint32(raw >> 32);
        rng.d = uint32(raw >> 128) ^ uint32(raw);
        if ((rng.a | rng.b | rng.c | rng.d) == 0) rng.d = 0x9e3779b9;
    }

    function _rotl(uint32 value, uint32 amount) private pure returns (uint32) {
        return (value << amount) | (value >> (uint32(32) - amount));
    }

    /// @dev xoshiro128**; memory-state mutation is local to one deterministic derivation.
    function _next(RNGState memory rng) private pure returns (uint32 result) {
        unchecked {
            result = _rotl(rng.b * 5, 7) * 9;
            uint32 t = rng.b << 9;
            rng.c ^= rng.a;
            rng.d ^= rng.b;
            rng.b ^= rng.c;
            rng.a ^= rng.d;
            rng.c ^= t;
            rng.d = _rotl(rng.d, 11);
        }
    }

    function _integer(uint32 word, uint256 maximum) private pure returns (uint256) {
        return uint256(word) * maximum / UINT32_RANGE;
    }

    function _pick(uint32 word, uint16 total, uint16[] memory thresholds) private pure returns (uint8) {
        for (uint8 i = 0; i < thresholds.length; i++) {
            if (uint256(word) * total <= uint256(thresholds[i]) * UINT32_RANGE) return i;
        }
        return uint8(thresholds.length - 1);
    }

    function _typeThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](7); v[0]=5000; v[1]=7000; v[2]=8500; v[3]=9300; v[4]=9600; v[5]=9700; v[6]=9709;
    }
    function _backgroundThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](6); v[0]=45; v[1]=65; v[2]=80; v[3]=90; v[4]=97; v[5]=100;
    }
    function _extensionThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](24); uint16[24] memory x=[uint16(10),19,27,34,40,46,52,58,63,68,72,76,80,83,86,89,92,94,96,97,99,101,102,105];
        // Preserve the browser's total weight (105); the explicit total argument guards drift.
        for(uint256 i;i<24;i++) v[i]=x[i];
    }
    function _faceThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](5); v[0]=38; v[1]=60; v[2]=76; v[3]=90; v[4]=100;
    }
    function _eyeThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](17); uint16[17] memory x=[uint16(28),39,49,59,61,69,76,83,88,91,93,94,96,97,98,99,100]; for(uint256 i;i<17;i++) v[i]=x[i];
    }
    function _stateThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](8); uint16[8] memory x=[uint16(40),60,75,85,92,96,99,100]; for(uint256 i;i<8;i++) v[i]=x[i];
    }
    function _toolCountThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](8); uint16[8] memory x=[uint16(4),14,42,74,90,97,99,100]; for(uint256 i;i<8;i++) v[i]=x[i];
    }
    function _accessoryThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](10); uint16[10] memory x=[uint16(38),50,59,67,74,80,86,91,96,100]; for(uint256 i;i<10;i++) v[i]=x[i];
    }
    function _collarThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](6); uint16[6] memory x=[uint16(35),55,73,85,95,100]; for(uint256 i;i<6;i++) v[i]=x[i];
    }
    function _chassisThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](8); uint16[8] memory x=[uint16(25),41,56,68,80,90,96,100]; for(uint256 i;i<8;i++) v[i]=x[i];
    }
    function _personalityThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](8); uint16[8] memory x=[uint16(24),44,60,74,86,94,98,100]; for(uint256 i;i<8;i++) v[i]=x[i];
    }
    function _colorwayThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](7); uint16[7] memory x=[uint16(940),955,970,982,992,997,1000]; for(uint256 i;i<7;i++) v[i]=x[i];
    }
    function _voiceThresholds() private pure returns (uint16[] memory v) {
        v = new uint16[](8); uint16[8] memory x=[uint16(24),44,60,75,87,95,98,100]; for(uint256 i;i<8;i++) v[i]=x[i];
    }

    function _agentTypeName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Worker Agent"; if(i==1)return "Analyst Agent"; if(i==2)return "Coordinator"; if(i==3)return "Oracle Agent"; if(i==4)return "Autonomous Agent"; if(i==5)return "Rogue Agent"; return "Sentient Agent";
    }
    function _backgroundName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Terminal Green"; if(i==1)return "Terminal Blue"; if(i==2)return "Terminal Amber"; if(i==3)return "Grid Layer"; if(i==4)return "Deep Void"; return "Signal Noise";
    }
    function _extensionName(uint8 i) private pure returns (string memory) {
        if(i==0)return "None"; if(i==1)return "Signal Array"; if(i==2)return "Single Spike"; if(i==3)return "Triple Antenna"; if(i==4)return "Satellite Dish"; if(i==5)return "Memory Fins"; if(i==6)return "Dome Cap"; if(i==7)return "Cooling Vents"; if(i==8)return "Broadcast Ring"; if(i==9)return "Data Stream"; if(i==10)return "Crown Array"; if(i==11)return "Broken Array"; if(i==12)return "Twin Spires"; if(i==13)return "Low Sweep"; if(i==14)return "Solar Panel"; if(i==15)return "Mesh Canopy"; if(i==16)return "Forked Spike"; if(i==17)return "Broadcast Tower"; if(i==18)return "Sensor Cluster"; if(i==19)return "Void Extension"; if(i==20)return "WiFi Signal"; if(i==21)return "Loading Ring"; if(i==22)return "Reasoning Trace"; return "Bow";
    }
    function _faceName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Open"; if(i==1)return "Screen"; if(i==2)return "Visor Band"; if(i==3)return "Reflective"; return "Textured";
    }
    function _eyeName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Dual Standard"; if(i==1)return "Single Eye"; if(i==2)return "Visor"; if(i==3)return "Compound"; if(i==4)return "Focus Lock"; if(i==5)return "Scanner Line"; if(i==6)return "Asymmetric"; if(i==7)return "Stacked"; if(i==8)return "Deep Pupil"; if(i==9)return "No Eyes"; if(i==10)return "HAL Eye"; if(i==11)return "Loop Eyes"; if(i==12)return "Cursor Eyes"; if(i==13)return "Diff Eyes"; if(i==14)return "Portal Eyes"; if(i==15)return "Swarm Eyes"; return "404 Eyes";
    }
    function _stateName(uint8 i) private pure returns (string memory) {
        if(i==0)return "RUNNING"; if(i==1)return "IDLE"; if(i==2)return "SLEEPING"; if(i==3)return "PROCESSING"; if(i==4)return "CRASHED"; if(i==5)return "FORKED"; if(i==6)return "AUTONOMOUS"; return "ELEVATED";
    }
    function _accessoryName(uint8 i) private pure returns (string memory) {
        if(i==0)return "None"; if(i==1)return "Laser Eyes"; if(i==2)return "Thinking..."; if(i==3)return "Context Bar"; if(i==4)return "429 Badge"; if(i==5)return "Clippy"; if(i==6)return "Glitch Band"; if(i==7)return "Token Counter"; if(i==8)return "Refusal Lock"; return "Prompt Injection";
    }
    function _collarName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Standard Collar"; if(i==1)return "Heavy Collar"; if(i==2)return "Data Collar"; if(i==3)return "Minimal"; if(i==4)return "Floating Head"; return "Armored Collar";
    }
    function _chassisName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Balanced"; if(i==1)return "Top Heavy"; if(i==2)return "Low Rider"; if(i==3)return "Left Lean"; if(i==4)return "Right Lean"; if(i==5)return "Pinched"; if(i==6)return "Split Shell"; return "Soft Shell";
    }
    function _personalityName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Deadpan"; if(i==1)return "Curious"; if(i==2)return "Restless"; if(i==3)return "Cautious"; if(i==4)return "Smug"; if(i==5)return "Dreamy"; if(i==6)return "Chaotic"; return "Zen";
    }
    function _colorwayName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Native Signal"; if(i==1)return "Phosphor"; if(i==2)return "Ultraviolet"; if(i==3)return "Thermal"; if(i==4)return "Null Silver"; if(i==5)return "Golden Error"; return "Monochrome";
    }
    function _voiceName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Soft Ping"; if(i==1)return "Terminal Tick"; if(i==2)return "Modem Chirp"; if(i==3)return "Wonky Square"; if(i==4)return "Low Thrum"; if(i==5)return "Error Stutter"; if(i==6)return "Choir Bits"; return "Silent Process";
    }
    function _memoryName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Shallow"; if(i==1)return "Standard"; if(i==2)return "Deep"; return "Persistent";
    }
    function _toolName(uint8 i) private pure returns (string memory) {
        if(i==0)return "Database Socket"; if(i==1)return "Network Wire"; if(i==2)return "Receipt Log"; if(i==3)return "Memory Stack"; if(i==4)return "Context Bracket"; if(i==5)return "Kill Switch"; if(i==6)return "Recursive Loop"; return "Sensor Node";
    }
}
