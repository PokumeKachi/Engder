import React, { useCallback, useEffect, useReducer, useRef } from "react";

import {
    Dimensions,
    Platform,
    StyleSheet,
    Text,
    View,
    PanResponder,
    Animated,
} from "react-native";

import { useFonts } from "expo-font";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";

// Dimensions
const { width } = Dimensions.get("window");

// Word data
let words = null;

// Interaction state
let posX = 0.0;
let gradRed = 0.0;
let gradGreen = 0.0;
let rotation = 0;

let isWord = false;

const normalColor = "#920050";
let textColor = normalColor;

const initialWord = "Swipe right for the next word, left for definition";

let word = initialWord;

// Constants
const MAX_ROTATION = 20;
const MAX_PAN = 0.05;
const MAX_GRAD_OPACITY = 0.25;

// Storage
const saveData = async (key, value) => {
    try {
        await AsyncStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.error("Error saving data:", error);
    }
};

const getData = async (key) => {
    try {
        const jsonValue = await AsyncStorage.getItem(key);
        return jsonValue != null ? JSON.parse(jsonValue) : null;
    } catch (error) {
        console.error("Error retrieving data:", error);
        return null;
    }
};

// Word selection
const nextWord = () => {
    if (!Array.isArray(words) || words.length === 0) {
        return false;
    }

    word = words[Math.floor(Math.random() * words.length)];
    textColor = "#6200EE";
    isWord = true;

    return true;
};

// Interpolation
const lerp = (start, end, alpha) => (1.0 - alpha) * start + alpha * end;

export default function App() {
    const [, forceUpdate] = useReducer((x) => x + 1, 0);

    // Invalidates outstanding dictionary requests
    // when the user moves to another word or resets.
    const definitionRequest = useRef(0);

    // Load cached words or download them.
    useEffect(() => {
        let cancelled = false;

        const loadWords = async () => {
            try {
                const cached = await getData("10000-data");

                if (Array.isArray(cached) && cached.length > 0) {
                    words = cached;
                } else {
                    const response = await fetch(
                        "https://raw.githubusercontent.com/jeremy-rifkin/Wordlist/refs/heads/master/master.txt",
                    );

                    if (!response.ok) {
                        throw new Error(
                            `Word list request failed: ${response.status}`,
                        );
                    }

                    const data = await response.text();

                    words = data
                        .split(/\r?\n/)
                        .map((item) => item.trim())
                        .filter((item) => item.length > 2);

                    await saveData("10000-data", words);
                }

                if (!cancelled) {
                    forceUpdate();
                }
            } catch (error) {
                console.error("Error loading words:", error);
            }
        };

        loadWords();

        return () => {
            cancelled = true;
        };
    }, []);

    // Next word action.
    const nextWordAndRender = useCallback(() => {
        definitionRequest.current++;

        if (nextWord()) {
            forceUpdate();
        }
    }, []);

    // Definition action.
    const showDefinition = useCallback(async () => {
        // If already viewing a definition, go to another word.
        if (!isWord) {
            nextWordAndRender();
            return;
        }

        const requestedWord = word;
        const requestId = ++definitionRequest.current;

        textColor = normalColor;
        isWord = false;

        forceUpdate();

        try {
            const response = await fetch(
                "https://api.dictionaryapi.dev/api/v2/entries/en/" +
                    encodeURIComponent(requestedWord),
            );

            if (!response.ok) {
                throw new Error(
                    `Dictionary request failed: ${response.status}`,
                );
            }

            const data = await response.json();

            const definition =
                data?.[0]?.meanings?.[0]?.definitions?.[0]?.definition;

            // Ignore outdated responses.
            if (requestId !== definitionRequest.current) {
                return;
            }

            if (typeof definition === "string" && definition.length > 0) {
                word = definition;
            } else {
                nextWord();
            }
        } catch (error) {
            if (requestId === definitionRequest.current) {
                console.error("Error retrieving definition:", error);
                nextWord();
            }
        }

        if (requestId === definitionRequest.current) {
            forceUpdate();
        }
    }, [nextWordAndRender]);

    // Keyboard controls (web only).
    useEffect(() => {
        if (Platform.OS !== "web" || typeof window === "undefined") {
            return;
        }

        const handleKeyDown = (event) => {
            const target = event.target;
            const tagName = target?.tagName?.toUpperCase();

            // Don't intercept keys while typing in an input.
            if (
                target?.isContentEditable ||
                ["INPUT", "TEXTAREA", "SELECT"].includes(tagName)
            ) {
                return;
            }

            // Avoid repeated actions when holding a key.
            if (event.repeat) {
                return;
            }

            const key = event.key.toLowerCase();

            if (key === "arrowright" || key === "d" || event.code === "Space") {
                event.preventDefault();
                nextWordAndRender();
            } else if (key === "arrowleft" || key === "a") {
                event.preventDefault();
                showDefinition();
            } else if (key === "escape") {
                event.preventDefault();

                definitionRequest.current++;

                word = initialWord;
                textColor = normalColor;
                isWord = false;

                posX = 0;
                rotation = 0;
                gradRed = 0;
                gradGreen = 0;

                forceUpdate();
            }
        };

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [nextWordAndRender, showDefinition]);

    // Swipe gestures.
    const panResponder = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: () => true,

            onPanResponderMove: (event, gestureState) => {
                const xValue = gestureState.dx;
                const xRatio = xValue / width;

                posX = (xValue / 2.0) * Math.abs(xRatio);

                rotation = Math.max(
                    -MAX_ROTATION,
                    Math.min(MAX_ROTATION, (xValue / 30.0) * Math.abs(xRatio)),
                );

                if (xRatio >= MAX_PAN) {
                    gradGreen = Math.min(MAX_GRAD_OPACITY, xRatio - MAX_PAN);
                } else {
                    gradGreen = 0.0;
                }

                if (xRatio <= -MAX_PAN) {
                    gradRed = Math.min(
                        MAX_GRAD_OPACITY,
                        (MAX_PAN - xRatio) / 2,
                    );
                } else {
                    gradRed = 0.0;
                }

                forceUpdate();
            },

            onPanResponderRelease: (event, gestureState) => {
                const xRatio = posX / width;

                // Animate the card back to its original position.
                const intervalID = setInterval(() => {
                    let update = false;

                    if (Math.abs(posX) > 0.2) {
                        posX = lerp(posX, 0.0, 0.1);
                        update = true;
                    }

                    if (Math.abs(rotation) > 0.1) {
                        rotation = lerp(rotation, 0, 0.1);
                        update = true;
                    }

                    if (Math.abs(gradGreen) > 0.01) {
                        gradGreen = lerp(gradGreen, 0, 0.05);
                        update = true;
                    }

                    if (Math.abs(gradRed) > 0.01) {
                        gradRed = lerp(gradRed, 0, 0.05);
                        update = true;
                    }

                    if (!update) {
                        clearInterval(intervalID);
                    }

                    forceUpdate();
                }, 10);

                // Swipe right: next word.
                if (xRatio >= MAX_PAN) {
                    nextWordAndRender();
                }

                // Swipe left: definition.
                if (xRatio <= -MAX_PAN) {
                    showDefinition();
                }
            },
        }),
    ).current;

    // Fonts.
    const [fontsLoaded] = useFonts({
        JetBrains: require("./assets/fonts/JetBrains.ttf"),
        SoftRegular: require("./assets/fonts/SoftRegular.ttf"),
        SoftBold: require("./assets/fonts/SoftBold.ttf"),
    });

    if (!fontsLoaded) {
        return <Text>Loading...</Text>;
    }

    return (
        <View style={styles.container}>
            <LinearGradient
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.linearGradient}
                colors={[
                    `rgba(255,50,50,${gradRed})`,
                    "transparent",
                    `rgba(50,255,50,${gradGreen})`,
                ]}
            />

            <Animated.View
                style={{
                    width: "100%",
                    height: "100%",
                }}
                {...panResponder.panHandlers}
            >
                <Text
                    adjustsFontSizeToFit
                    style={{
                        fontSize: 32,
                        fontFamily: "SoftBold",

                        transform: [
                            { translateX: posX },
                            { translateY: -Math.abs(posX) * 0.1 },
                            { rotateZ: rotation + "deg" },
                        ],

                        color: textColor,

                        alignSelf: "center",
                        textAlign: "center",
                        textAlignVertical: "center",
                        width: "100%",
                        height: "100%",
                    }}
                >
                    {word}
                </Text>
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#9955FF",
        alignItems: "stretch",
        justifyContent: "center",
    },

    linearGradient: {
        flex: 1,
        backgroundColor: "transparent",
        width: "100%",
        height: "100%",
        position: "absolute",
    },
});
