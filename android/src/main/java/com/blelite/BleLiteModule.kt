package com.blelite

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule

@ReactModule(name = BleLiteModule.NAME)
class BleLiteModule(reactContext: ReactApplicationContext) :
    NativeBleLiteSpec(reactContext) {

    override fun getName(): String = NAME

    override fun isAvailable(): Boolean = false

    companion object {
        const val NAME = "BleLite"
    }
}
