// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

//import "https://github.com/smartcontractkit/chainlink/blob/develop/contracts/src/v0.8/ChainlinkClient.sol";

import "@chainlink/contracts/src/v0.8/ChainlinkClient.sol";
import "@chainlink/contracts/src/v0.8/ConfirmedOwner.sol";

contract KBDataAccessControl is AccessControl, Ownable, ChainlinkClient {
    //role management
    bytes32 public constant GET_KB_DATA_ROLE = keccak256("GET_KB_DATA_ROLE");
    bytes32 public constant UPDATE_REPUTATION_ROLE = keccak256("UPDATE_REPUTATION_ROLE");

    //chainlink
    //uint256 public currentPrice;
    using Chainlink for Chainlink.Request;
    address private oracle;
    bytes32 private jobId;
    uint256 private fee;
    bytes responseBytes;
    event RequestVolume(bytes32 indexed requestId, uint256 volume);

    string private knowledge;
    uint256 private knowledge_oracle;
    uint256 private reputation;

    modifier inRange(uint256 _value) {
        require(_value >= 0 && _value <= 5, "Value must be between 0 and 5");
        _;
    }

    constructor() Ownable(msg.sender) {
        knowledge = "Hello World";
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(GET_KB_DATA_ROLE, msg.sender);
        _grantRole(UPDATE_REPUTATION_ROLE, msg.sender);

        //_setChainlinkToken(0x779877A7B0D9E8603169DdbD7836e478b4624789);
        //oracle = 0x0FaCf846af22BCE1C7f88D1d55A038F27747eD2B;
        //jobId = "8ced832954544a3c98543c94a51d6a8d";
        //fee = 0; // set the fee to 0 LINK

        _setChainlinkToken(0x779877A7B0D9E8603169DdbD7836e478b4624789);
        _setChainlinkOracle(0x6090149792dAAeE9D1D568c9f9a6F6B46AA29eFD);
        jobId = "ca98366cc7314957b8c012c72f05aeeb";
        fee = (1 * LINK_DIVISIBILITY) / 10; // 0,1 * 10**18 (Varies by network and job)
    }

    function grantPermission(address user) public {
        require(hasRole(DEFAULT_ADMIN_ROLE, msg.sender), "Caller is not authorized to grant permission");
        grantRole(GET_KB_DATA_ROLE, user);
        grantRole(UPDATE_REPUTATION_ROLE, user);
    }

    function revokePermission(address user) public {
        require(hasRole(DEFAULT_ADMIN_ROLE, msg.sender), "Caller is not authorized to revoke permission");
        revokeRole(GET_KB_DATA_ROLE, user);
        revokeRole(UPDATE_REPUTATION_ROLE, user);
    }

    function requestKBData() public onlyRole(GET_KB_DATA_ROLE) returns (bytes32 requestId) {
        Chainlink.Request memory request = _buildChainlinkRequest(
            jobId,
            address(this),
            this.fulfill.selector
        );

        request._add(
            "get",
            "https://min-api.cryptocompare.com/data/pricemultifull?fsyms=ETH&tsyms=USD"
        );
        request._add("path", "RAW,ETH,USD,VOLUME24HOUR"); // Chainlink nodes 1.0.0 and later support this format

        int256 timesAmount = 10 ** 18;
        request._addInt("times", timesAmount);

        // Sends the request
        return _sendChainlinkRequest(request, fee);
    }

    function updateReputation(uint256 newReputation) public inRange(newReputation){
        require(hasRole(UPDATE_REPUTATION_ROLE, msg.sender), "Caller is not authorized to update reputation");
        reputation = newReputation;
    }

    function getKBData() public view returns (string memory) {
        require(hasRole(GET_KB_DATA_ROLE, msg.sender), "Caller is not authorized to get KB data");
        return knowledge;
    }

    /**
   * Receive the response in the form of uint256
   */
    function fulfill(
        bytes32 _requestId,
        uint256 _volume
    ) public recordChainlinkFulfillment(_requestId) {
        emit RequestVolume(_requestId, _volume);
        knowledge_oracle = _volume;
    }

    /**
     * @notice Authenticate whether an `account` possesses the specified role.
     * @dev This is a lightweight wrapper around {AccessControl-hasRole}.
     * It reverts when an unknown role hash is passed to guard against typos.
     * @param account The wallet address to check.
     * @param roleName The role identifier bytes32 constant (e.g., GET_KB_DATA_ROLE).
     * @return True if the account has the role, false otherwise.
     */

    function authenticateRole(address account, string memory roleName) public view returns (bool) {
        bytes32 roleHash = keccak256(bytes(roleName));

        require(
            roleHash == GET_KB_DATA_ROLE ||
            roleHash == UPDATE_REPUTATION_ROLE ||
            roleHash == DEFAULT_ADMIN_ROLE,
            "KBDataAccessControl: unknown role"
        );

        return hasRole(roleHash, account);
    }


    /**
     * Allow withdraw of Link tokens from the contract
     */
    function withdrawLink() public onlyOwner {
        LinkTokenInterface link = LinkTokenInterface(_chainlinkTokenAddress());
        require(
            link.transfer(msg.sender, link.balanceOf(address(this))),
            "Unable to transfer"
        );
    }
}
